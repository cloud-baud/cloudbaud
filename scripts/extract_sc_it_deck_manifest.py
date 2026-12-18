"""
Extract manifest.json with slide titles, speaker notes, and clickable/editable
shape & table-cell geometry from the SC IT Alignment Briefing .pptx deck.
"""

import datetime
import json
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

DEST_DIR = Path(__file__).resolve().parent.parent / "public" / "decks" / "sc-it-alignment-briefing"
PPTX_PATH = DEST_DIR / "Seattle-Technical-BYOC-Bootcamps-IT-Alignment-Briefing.pptx"
MANIFEST_PATH = DEST_DIR / "manifest.json"

A_NS = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
P_NS = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
R_NS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
REL_NS = "{http://schemas.openxmlformats.org/package/2006/relationships}"

ALIGN_MAP = {
    "l": "left",
    "ctr": "center",
    "r": "right",
    "just": "left",
}


def clamp(val, lo=0.0, hi=100.0):
    return max(lo, min(hi, val))


def is_boilerplate(txt):
    u = txt.upper()
    if "SEATTLE CENTRAL COLLEGE" in u:
        return True
    if "CONTRACT NO. C6951" in u:
        return True
    if txt.startswith("Slide ") and re.search(r"\bof\b", txt):
        return True
    if "SECTION DIVIDER" in u:
        return True
    return False


def hex_luma(hex_color):
    s = hex_color.lstrip("#")
    if len(s) != 6:
        return 255.0
    r, g, b = int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def find_solid_srgb(el):
    if el is None:
        return None
    sf = el.find(f"{A_NS}solidFill")
    if sf is not None:
        clr = sf.find(f"{A_NS}srgbClr")
        if clr is not None and "val" in clr.attrib:
            return f"#{clr.attrib['val'].upper()}"
    return None


def extract_txbody_info(tx_body, default_fg):
    if tx_body is None:
        return "", 11.0, False, default_fg, "left"

    lines = []
    font_size = None
    bold = None
    color_hex = None
    align = "left"

    for p in tx_body.findall(f"{A_NS}p"):
        p_pr = p.find(f"{A_NS}pPr")
        if p_pr is not None and "algn" in p_pr.attrib:
            align = ALIGN_MAP.get(p_pr.attrib["algn"], "left")
        parts = []
        for r in p.findall(f"{A_NS}r"):
            r_pr = r.find(f"{A_NS}rPr")
            if r_pr is not None:
                if font_size is None and "sz" in r_pr.attrib:
                    font_size = int(r_pr.attrib["sz"]) / 100.0
                if bold is None and "b" in r_pr.attrib:
                    bold = r_pr.attrib["b"] in ("1", "true", "True")
                if color_hex is None:
                    c = find_solid_srgb(r_pr)
                    if c:
                        color_hex = c
            t = r.find(f"{A_NS}t")
            if t is not None and t.text:
                parts.append(t.text)
        # Also pick up <a:fld> text if any
        for fld in p.findall(f"{A_NS}fld"):
            t = fld.find(f"{A_NS}t")
            if t is not None and t.text:
                parts.append(t.text)
        line = "".join(parts)
        if line.strip():
            lines.append(line)

    if font_size is None:
        def_rpr = tx_body.find(f".//{A_NS}defRPr")
        if def_rpr is not None and "sz" in def_rpr.attrib:
            font_size = int(def_rpr.attrib["sz"]) / 100.0

    return (
        "\n".join(lines),
        round(font_size or 11.0, 2),
        bool(bold),
        color_hex or default_fg,
        align,
    )


def main():
    if not PPTX_PATH.exists():
        raise FileNotFoundError(f"Missing PPTX: {PPTX_PATH}")

    with zipfile.ZipFile(PPTX_PATH) as z:
        pres = ET.fromstring(z.read("ppt/presentation.xml"))
        sld_sz = pres.find(f"{P_NS}sldSz")
        slide_w = int(sld_sz.attrib["cx"])
        slide_h = int(sld_sz.attrib["cy"])

        slide_files = []
        rels_path = "ppt/_rels/presentation.xml.rels"
        if rels_path in z.namelist():
            pres_rels = ET.fromstring(z.read(rels_path))
            rid_map = {
                rel.attrib["Id"]: rel.attrib.get("Target", "")
                for rel in pres_rels.iter(f"{REL_NS}Relationship")
                if "Id" in rel.attrib
            }
            for sld_id in pres.findall(f".//{P_NS}sldIdLst/{P_NS}sldId"):
                rid = sld_id.attrib.get(f"{R_NS}id")
                target = rid_map.get(rid, "")
                if not target:
                    continue
                target_norm = target.lstrip("/")
                if not target_norm.startswith("ppt/"):
                    target_norm = target_norm.replace("../", "")
                    if not target_norm.startswith("ppt/"):
                        target_norm = f"ppt/{target_norm}"
                if target_norm in z.namelist():
                    slide_files.append(target_norm)

        if not slide_files:
            slide_files = sorted(
                [n for n in z.namelist() if re.match(r"^ppt/slides/slide\d+\.xml$", n)],
                key=lambda s: int(re.search(r"(\d+)", s).group(1)),
            )

        slides_out = []
        for idx, slide_path in enumerate(slide_files, 1):
            slide_num = int(re.search(r"(\d+)", slide_path).group(1))
            root = ET.fromstring(z.read(slide_path))

            # Determine slide background color
            bg_el = root.find(f".//{P_NS}bg")
            slide_bg = None
            if bg_el is not None:
                bg_pr = bg_el.find(f"{P_NS}bgPr")
                slide_bg = find_solid_srgb(bg_pr)
            if not slide_bg:
                slide_bg = "#FFFFFF"

            default_fg = "#F8FAFC" if hex_luma(slide_bg) < 128 else "#0F172A"

            # Collect all shapes with bounding boxes and fills first so transparent text boxes
            # can inherit the nearest enclosing card fill color
            filled_cards = []
            sp_entries = []
            sp_tree = root.find(f".//{P_NS}spTree")
            if sp_tree is not None:
                for sp in sp_tree.findall(f"{P_NS}sp"):
                    nv = sp.find(f".//{P_NS}cNvPr")
                    shape_name = nv.attrib.get("name", "") if nv is not None else ""
                    sp_pr = sp.find(f"{P_NS}spPr")
                    xfrm = sp_pr.find(f"{A_NS}xfrm") if sp_pr is not None else None
                    if xfrm is None:
                        continue
                    off = xfrm.find(f"{A_NS}off")
                    ext = xfrm.find(f"{A_NS}ext")
                    if off is None or ext is None:
                        continue
                    x = int(off.attrib["x"])
                    y = int(off.attrib["y"])
                    w = int(ext.attrib["cx"])
                    h = int(ext.attrib["cy"])
                    if w <= 0 or h <= 0:
                        continue
                    fill_hex = find_solid_srgb(sp_pr)
                    if fill_hex:
                        filled_cards.append((w * h, x, y, x + w, y + h, fill_hex))
                    sp_entries.append((sp, shape_name, x, y, w, h, fill_hex))

            # Sort enclosing cards smallest-area first so innermost card wins
            filled_cards.sort(key=lambda item: item[0])

            editable_blocks = []
            all_lines = []

            for sp, shape_name, x, y, w, h, own_fill in sp_entries:
                bg_hex = own_fill
                if not bg_hex:
                    cx_mid = x + w / 2.0
                    cy_mid = y + h / 2.0
                    for _, bx1, by1, bx2, by2, card_fill in filled_cards:
                        if bx1 <= cx_mid <= bx2 and by1 <= cy_mid <= by2:
                            bg_hex = card_fill
                            break
                if not bg_hex:
                    bg_hex = slide_bg

                card_fg = "#F8FAFC" if hex_luma(bg_hex) < 128 else "#0F172A"
                tx_body = sp.find(f"{P_NS}txBody")
                text, font_pt, bold, color_hex, align = extract_txbody_info(tx_body, card_fg)
                if not text.strip():
                    continue

                for line in text.splitlines():
                    if line.strip():
                        all_lines.append(line.strip())

                editable_blocks.append({
                    "id": shape_name,
                    "kind": "shape",
                    "shapeName": shape_name,
                    "xPct": round(clamp(x / slide_w * 100.0), 3),
                    "yPct": round(clamp(y / slide_h * 100.0), 3),
                    "wPct": round(clamp(w / slide_w * 100.0), 3),
                    "hPct": round(clamp(h / slide_h * 100.0), 3),
                    "text": text,
                    "fontSizePt": font_pt,
                    "bold": bold,
                    "colorHex": color_hex,
                    "bgHex": bg_hex,
                    "align": align,
                })

            # Extract table cells from <p:graphicFrame>
            if sp_tree is not None:
                for gf in sp_tree.findall(f"{P_NS}graphicFrame"):
                    nv = gf.find(f".//{P_NS}cNvPr")
                    tbl_name = nv.attrib.get("name", "Table") if nv is not None else "Table"
                    xfrm = gf.find(f"{P_NS}xfrm")
                    if xfrm is None:
                        continue
                    off = xfrm.find(f"{A_NS}off")
                    ext = xfrm.find(f"{A_NS}ext")
                    if off is None or ext is None:
                        continue
                    tx0 = int(off.attrib["x"])
                    ty0 = int(off.attrib["y"])
                    tbl = gf.find(f".//{A_NS}tbl")
                    if tbl is None:
                        continue
                    grid = tbl.find(f"{A_NS}tblGrid")
                    col_widths = [int(gc.attrib["w"]) for gc in grid.findall(f"{A_NS}gridCol")] if grid is not None else []
                    cur_y = ty0
                    for r_idx, tr in enumerate(tbl.findall(f"{A_NS}tr"), 1):
                        rh = int(tr.attrib.get("h", "0"))
                        cur_x = tx0
                        for c_idx, tc in enumerate(tr.findall(f"{A_NS}tc"), 1):
                            cw = col_widths[c_idx - 1] if c_idx - 1 < len(col_widths) else 0
                            tc_pr = tc.find(f"{A_NS}tcPr")
                            cell_bg = find_solid_srgb(tc_pr) or ("#0F172A" if r_idx == 1 else "#FFFFFF")
                            cell_fg = "#F8FAFC" if hex_luma(cell_bg) < 128 else "#0F172A"
                            tx_body = tc.find(f"{A_NS}txBody")
                            text, font_pt, bold, color_hex, align = extract_txbody_info(tx_body, cell_fg)
                            if cw > 0 and rh > 0:
                                editable_blocks.append({
                                    "id": f"table:{tbl_name}:r{r_idx}:c{c_idx}",
                                    "kind": "table_cell",
                                    "shapeName": tbl_name,
                                    "row": r_idx,
                                    "col": c_idx,
                                    "xPct": round(clamp(cur_x / slide_w * 100.0), 3),
                                    "yPct": round(clamp(cur_y / slide_h * 100.0), 3),
                                    "wPct": round(clamp(cw / slide_w * 100.0), 3),
                                    "hPct": round(clamp(rh / slide_h * 100.0), 3),
                                    "text": text,
                                    "fontSizePt": font_pt,
                                    "bold": bold,
                                    "colorHex": color_hex,
                                    "bgHex": cell_bg,
                                    "align": align,
                                })
                            cur_x += cw
                        cur_y += rh

            title = ""
            for l in all_lines:
                if not is_boilerplate(l):
                    title = l
                    break
            if not title and all_lines:
                title = all_lines[0]

            notes_text = ""
            rels_path = f"ppt/slides/_rels/slide{slide_num}.xml.rels"
            notes_path = None
            if rels_path in z.namelist():
                rels_root = ET.fromstring(z.read(rels_path))
                for rel in rels_root.iter(f"{REL_NS}Relationship"):
                    if rel.attrib.get("Type", "").endswith("/notesSlide"):
                        target = rel.attrib.get("Target", "").replace("../", "ppt/")
                        if target in z.namelist():
                            notes_path = target
                            break
            if not notes_path:
                candidate = f"ppt/notesSlides/notesSlide{slide_num}.xml"
                if candidate in z.namelist():
                    notes_path = candidate
            if notes_path:
                nroot = ET.fromstring(z.read(notes_path))
                note_paras = []
                for sp in nroot.iter(f"{P_NS}sp"):
                    ph = sp.find(f".//{P_NS}ph")
                    if ph is not None and ph.attrib.get("type") == "sldNum":
                        continue
                    for p in sp.iter(f"{A_NS}p"):
                        txt = "".join(t.text for t in p.iter(f"{A_NS}t") if t.text).strip()
                        if txt:
                            note_paras.append(txt)
                notes_text = "\n".join(note_paras)

            slides_out.append({
                "index": idx,
                "title": title,
                "imageUrl": f"/decks/sc-it-alignment-briefing/slide-{idx:02d}.png",
                "notes": notes_text,
                "editableBlocks": editable_blocks,
            })

    manifest = {
        "title": "Seattle Technical BYOC Bootcamps — IT Alignment Briefing",
        "filename": "Seattle Technical BYOC Bootcamps - IT Alignment Briefing.pptx",
        "pptxUrl": "/decks/sc-it-alignment-briefing/Seattle-Technical-BYOC-Bootcamps-IT-Alignment-Briefing.pptx",
        "pdfUrl": "/decks/sc-it-alignment-briefing/Seattle-Technical-BYOC-Bootcamps-IT-Alignment-Briefing.pdf",
        "slideCount": len(slides_out),
        "updatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "slides": slides_out,
    }

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {MANIFEST_PATH} ({len(slides_out)} slides)")
    for s in slides_out:
        print(f"  {s['index']:02d}: {len(s['editableBlocks'])} editableBlocks | {s['title']}")


if __name__ == "__main__":
    main()
