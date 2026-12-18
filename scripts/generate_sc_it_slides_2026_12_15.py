"""
Generate an animated 3-slide 16:9 PowerPoint deck for the Seattle Colleges IT
Alignment Meeting (Dec 15, 2026) under Contract No. C6951, with ECMA-376
click-by-click entrance animations for:
  1. Entra ID Federation 5-step OIDC/PKCE Call Flow + Azure Secret Handling
  2. Microsoft Graph API 5-step Server-Proxy Call Flow & Least-Privilege Scopes
  3. Azure Landing Zone (Management Group, Azure Key Vault Secrets, Terraform IaC)

Output: d:\repos\cloudbaud.com\docs\SC-IT-Alignment-2026-12-15.pptx
"""

from pathlib import Path
from lxml import etree
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

OUTPUT_PATH = Path(__file__).resolve().parent.parent / "docs" / "SC-IT-Alignment-2026-12-15.pptx"

# Color palette
NAVY = RGBColor(0x0F, 0x17, 0x2A)
SLATE = RGBColor(0x33, 0x41, 0x55)
MUTED = RGBColor(0x64, 0x74, 0x8B)
BORDER = RGBColor(0xCB, 0xD5, 0xE1)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
SOFT_BG = RGBColor(0xF8, 0xFA, 0xFC)

AZURE_BLUE = RGBColor(0x00, 0x78, 0xD4)
AZURE_LIGHT = RGBColor(0xEF, 0xF6, 0xFF)
AZURE_BORDER = RGBColor(0x93, 0xC5, 0xFD)

SEATEC_TEAL = RGBColor(0x05, 0x96, 0x69)
SEATEC_LIGHT = RGBColor(0xEC, 0xFD, 0xF5)
SEATEC_BORDER = RGBColor(0x6E, 0xE7, 0xB7)

USJOBS_AMBER = RGBColor(0xD9, 0x77, 0x06)
USJOBS_LIGHT = RGBColor(0xFF, 0xFB, 0xEB)
USJOBS_BORDER = RGBColor(0xFC, 0xD3, 0x4D)

KV_PURPLE = RGBColor(0x7C, 0x3A, 0xED)
KV_LIGHT = RGBColor(0xF5, 0xF3, 0xFF)
KV_BORDER = RGBColor(0xC4, 0xB5, 0xFD)

TF_INDIGO = RGBColor(0x5C, 0x4E, 0xE5)
TF_LIGHT = RGBColor(0xEE, 0xF2, 0xFF)
TF_BORDER = RGBColor(0xA5, 0xB4, 0xFC)

RED_DARK = RGBColor(0x99, 0x1B, 0x1B)
RED_LIGHT = RGBColor(0xFE, 0xF2, 0xF2)
RED_BORDER = RGBColor(0xFC, 0xA5, 0xA5)

P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"


def add_header(slide, title_text, subtitle_text, badge_text):
    # Top Navy Banner
    banner = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.88)
    )
    banner.fill.solid()
    banner.fill.fore_color.rgb = NAVY
    banner.line.fill.background()

    # Title
    tb = slide.shapes.add_textbox(Inches(0.4), Inches(0.1), Inches(10.2), Inches(0.42))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
    p = tf.paragraphs[0]
    p.text = title_text
    p.font.name = "Calibri"
    p.font.size = Pt(18)
    p.font.bold = True
    p.font.color.rgb = WHITE

    # Subtitle
    sb = slide.shapes.add_textbox(Inches(0.4), Inches(0.5), Inches(10.4), Inches(0.3))
    sf = sb.text_frame
    sf.word_wrap = True
    sf.margin_left = sf.margin_top = sf.margin_right = sf.margin_bottom = 0
    sp = sf.paragraphs[0]
    sp.text = subtitle_text
    sp.font.name = "Calibri"
    sp.font.size = Pt(10.5)
    sp.font.color.rgb = RGBColor(0xCB, 0xD5, 0xE1)

    # Right Badge
    badge = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE, Inches(10.95), Inches(0.22), Inches(2.05), Inches(0.44)
    )
    badge.fill.solid()
    badge.fill.fore_color.rgb = AZURE_BLUE
    badge.line.fill.background()
    bf = badge.text_frame
    bf.word_wrap = True
    bf.vertical_anchor = MSO_ANCHOR.MIDDLE
    bp = bf.paragraphs[0]
    bp.alignment = PP_ALIGN.CENTER
    bp.text = badge_text
    bp.font.name = "Calibri"
    bp.font.size = Pt(10)
    bp.font.bold = True
    bp.font.color.rgb = WHITE


def add_footer(slide, slide_num):
    tb = slide.shapes.add_textbox(Inches(0.4), Inches(7.16), Inches(12.533), Inches(0.24))
    tf = tb.text_frame
    tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
    p = tf.paragraphs[0]
    p.text = (
        f"Seattle Central College · Continuing Education × CloudBaud, LLC  |  "
        f"Contract No. C6951  |  Dec 15, 2026 IT Alignment  |  Slide {slide_num} of 3 (Click to advance animations)"
    )
    p.font.name = "Calibri"
    p.font.size = Pt(8.5)
    p.font.color.rgb = MUTED


def add_card(
    slide,
    left,
    top,
    width,
    height,
    title="",
    body_lines=None,
    fill_rgb=SOFT_BG,
    border_rgb=BORDER,
    title_rgb=NAVY,
    body_rgb=SLATE,
    title_size=10.5,
    body_size=9.0,
    rounded=True,
    align=PP_ALIGN.LEFT,
):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    shp = slide.shapes.add_shape(shape_type, Inches(left), Inches(top), Inches(width), Inches(height))
    if rounded and len(shp.adjustments) > 0:
        shp.adjustments[0] = 0.06
    shp.fill.solid()
    shp.fill.fore_color.rgb = fill_rgb
    shp.line.color.rgb = border_rgb
    shp.line.width = Pt(1.25)

    tf = shp.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.TOP
    tf.margin_left = Inches(0.1)
    tf.margin_right = Inches(0.1)
    tf.margin_top = Inches(0.07)
    tf.margin_bottom = Inches(0.06)

    first_para = tf.paragraphs[0]
    first_para.alignment = align
    if title:
        first_para.text = title
        first_para.font.name = "Calibri"
        first_para.font.size = Pt(title_size)
        first_para.font.bold = True
        first_para.font.color.rgb = title_rgb
        first_para.space_after = Pt(2)
    else:
        first_para.text = ""

    for idx, line in enumerate(body_lines or []):
        p = first_para if (not title and idx == 0) else tf.add_paragraph()
        p.alignment = align
        p.text = line
        p.font.name = "Calibri"
        p.font.size = Pt(body_size)
        p.font.color.rgb = body_rgb
        p.space_after = Pt(1.5)
    return shp


def add_step_arrow(slide, left, top, width, height, label, fill_rgb, direction="right"):
    shp_type = MSO_SHAPE.RIGHT_ARROW if direction == "right" else MSO_SHAPE.LEFT_ARROW
    arr = slide.shapes.add_shape(shp_type, Inches(left), Inches(top), Inches(width), Inches(height))
    arr.fill.solid()
    arr.fill.fore_color.rgb = fill_rgb
    arr.line.fill.background()
    tf = arr.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf.margin_left = Inches(0.08)
    tf.margin_right = Inches(0.08)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    p.text = label
    p.font.name = "Calibri"
    p.font.size = Pt(8.8)
    p.font.bold = True
    p.font.color.rgb = WHITE
    return arr


def add_click_animations(slide, step_shape_groups):
    """
    Inject ECMA-376 <p:timing> XML into slide so each group of shape_ids
    fades in together on each mouse click.
    """
    if not step_shape_groups:
        return

    ns = P_NS
    p_tag = lambda name: f"{{{ns}}}{name}"

    existing = slide._element.find(p_tag("timing"))
    if existing is not None:
        slide._element.remove(existing)

    timing = etree.Element(p_tag("timing"))
    tn_lst = etree.SubElement(timing, p_tag("tnLst"))
    root_par = etree.SubElement(tn_lst, p_tag("par"))

    nid = 1

    def next_id():
        nonlocal nid
        val = str(nid)
        nid += 1
        return val

    root_ctn = etree.SubElement(
        root_par,
        p_tag("cTn"),
        id=next_id(),
        dur="indefinite",
        restart="never",
        nodeType="tmRoot",
    )
    root_children = etree.SubElement(root_ctn, p_tag("childTnLst"))
    seq = etree.SubElement(root_children, p_tag("seq"), concurrent="1", nextAc="seek")
    seq_ctn = etree.SubElement(
        seq, p_tag("cTn"), id=next_id(), dur="indefinite", nodeType="mainSeq"
    )
    seq_children = etree.SubElement(seq_ctn, p_tag("childTnLst"))

    all_spids = []
    for group in step_shape_groups:
        if not group:
            continue
        click_par = etree.SubElement(seq_children, p_tag("par"))
        click_ctn = etree.SubElement(click_par, p_tag("cTn"), id=next_id(), fill="hold")
        st_cond_1 = etree.SubElement(click_ctn, p_tag("stCondLst"))
        etree.SubElement(st_cond_1, p_tag("cond"), delay="indefinite")
        click_children = etree.SubElement(click_ctn, p_tag("childTnLst"))

        inner_par = etree.SubElement(click_children, p_tag("par"))
        inner_ctn = etree.SubElement(inner_par, p_tag("cTn"), id=next_id(), fill="hold")
        st_cond_2 = etree.SubElement(inner_ctn, p_tag("stCondLst"))
        etree.SubElement(st_cond_2, p_tag("cond"), delay="0")
        inner_children = etree.SubElement(inner_ctn, p_tag("childTnLst"))

        for idx, spid in enumerate(group):
            all_spids.append(spid)
            eff_par = etree.SubElement(inner_children, p_tag("par"))
            eff_ctn = etree.SubElement(
                eff_par,
                p_tag("cTn"),
                id=next_id(),
                presetID="10",
                presetClass="entr",
                presetSubtype="0",
                fill="hold",
                nodeType="clickEffect" if idx == 0 else "withEffect",
            )
            eff_st = etree.SubElement(eff_ctn, p_tag("stCondLst"))
            etree.SubElement(eff_st, p_tag("cond"), delay="0")
            eff_children = etree.SubElement(eff_ctn, p_tag("childTnLst"))

            # <p:set> style.visibility = visible
            p_set = etree.SubElement(eff_children, p_tag("set"))
            set_bhvr = etree.SubElement(p_set, p_tag("cBhvr"))
            set_ctn = etree.SubElement(set_bhvr, p_tag("cTn"), id=next_id(), dur="1", fill="hold")
            set_st = etree.SubElement(set_ctn, p_tag("stCondLst"))
            etree.SubElement(set_st, p_tag("cond"), delay="0")
            set_tgt = etree.SubElement(set_bhvr, p_tag("tgtEl"))
            etree.SubElement(set_tgt, p_tag("spTgt"), spid=str(spid))
            attr_lst = etree.SubElement(set_bhvr, p_tag("attrNameLst"))
            attr_name = etree.SubElement(attr_lst, p_tag("attrName"))
            attr_name.text = "style.visibility"
            to_el = etree.SubElement(p_set, p_tag("to"))
            etree.SubElement(to_el, p_tag("strVal"), val="visible")

            # <p:animEffect> fade in
            anim_eff = etree.SubElement(
                eff_children, p_tag("animEffect"), transition="in", filter="fade"
            )
            anim_bhvr = etree.SubElement(anim_eff, p_tag("cBhvr"))
            etree.SubElement(anim_bhvr, p_tag("cTn"), id=next_id(), dur="350")
            anim_tgt = etree.SubElement(anim_bhvr, p_tag("tgtEl"))
            etree.SubElement(anim_tgt, p_tag("spTgt"), spid=str(spid))

    prev_lst = etree.SubElement(seq, p_tag("prevCondLst"))
    prev_cond = etree.SubElement(prev_lst, p_tag("cond"), evt="onPrev", delay="0")
    prev_tgt = etree.SubElement(prev_cond, p_tag("tgtEl"))
    etree.SubElement(prev_tgt, p_tag("sldTgt"))

    next_lst = etree.SubElement(seq, p_tag("nextCondLst"))
    next_cond = etree.SubElement(next_lst, p_tag("cond"), evt="onNext", delay="0")
    next_tgt = etree.SubElement(next_cond, p_tag("tgtEl"))
    etree.SubElement(next_tgt, p_tag("sldTgt"))

    bld_lst = etree.SubElement(timing, p_tag("bldLst"))
    for spid in all_spids:
        etree.SubElement(bld_lst, p_tag("bldP"), spid=str(spid), grpId="0")

    slide._element.append(timing)


def build_slide_1_federation(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_header(
        slide,
        "Request 1 · Entra ID Federation into seattle-technical.com & usjobs.site",
        "Animated 5-Step OIDC + PKCE Call Flow  |  Azure Key Vault Secrets  |  Pros, Cons & FERPA Risk Mitigations",
        "DEC 15 · REQUEST 1",
    )

    # 4 Swimlane Columns (always visible)
    cols = [
        (0.4, "1. Student / Staff Browser", "User hits SeaTec or USJobs\n(No SC password entered in app)", SOFT_BG, BORDER, NAVY),
        (3.55, "2. SeaTec / USJobs + Auth Hub", "Supabase Auth + Synolic Hub\nOIDC Relying Party + JWT RBAC", SEATEC_LIGHT, SEATEC_BORDER, SEATEC_TEAL),
        (6.8, "3. Seattle Colleges Entra ID", "Authoritative Institutional IdP\nMFA · Conditional Access · Offboarding", AZURE_LIGHT, AZURE_BORDER, AZURE_BLUE),
        (9.95, "4. Azure Key Vault (Secrets)", "kv-seatec-platform-secrets\nClient Secret / FIC · Rotation Policy", KV_LIGHT, KV_BORDER, KV_PURPLE),
    ]
    for left, title, sub, fill, brd, t_rgb in cols:
        add_card(
            slide,
            left,
            1.02,
            2.95,
            0.74,
            title=title,
            body_lines=[sub],
            fill_rgb=fill,
            border_rgb=brd,
            title_rgb=t_rgb,
            body_rgb=SLATE,
            title_size=10.2,
            body_size=8.4,
            align=PP_ALIGN.CENTER,
        )
        # Vertical lane guide
        lane = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE, Inches(left + 1.46), Inches(1.8), Inches(0.03), Inches(3.25)
        )
        lane.fill.solid()
        lane.fill.fore_color.rgb = BORDER
        lane.line.fill.background()

    # Zero Password Exposure Boundary banner
    zb = add_card(
        slide,
        0.4,
        5.08,
        12.53,
        0.34,
        title="",
        body_lines=["ZERO PASSWORD EXPOSURE BOUNDARY — SC credentials never touch SeaTec, USJobs, or Supabase; disabling an Entra user immediately revokes access."],
        fill_rgb=AZURE_LIGHT,
        border_rgb=AZURE_BORDER,
        body_rgb=NAVY,
        body_size=8.8,
        rounded=False,
        align=PP_ALIGN.CENTER,
    )
    zb.text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE

    # Click-by-click Call Flow Steps (5 clicks)
    steps_anim = []

    # Click 1: Browser -> SeaTec/USJobs
    a1 = add_step_arrow(slide, 1.9, 1.95, 2.95, 0.42, "1. Click 'Sign in with Seattle Colleges' (PKCE)", SEATEC_TEAL, "right")
    p1 = add_card(slide, 0.45, 1.92, 1.35, 0.48, "Step 1", ["PKCE challenge"], WHITE, SEATEC_BORDER, SEATEC_TEAL, SLATE, 8.8, 8.0)
    steps_anim.append([a1.shape_id, p1.shape_id])

    # Click 2: SeaTec/USJobs -> SC Entra ID
    a2 = add_step_arrow(slide, 5.05, 2.50, 3.2, 0.42, "2. OIDC /authorize redirect + MFA & CA", AZURE_BLUE, "right")
    p2 = add_card(slide, 8.4, 2.47, 1.45, 0.48, "Step 2", ["Entra Login + MFA"], WHITE, AZURE_BORDER, AZURE_BLUE, SLATE, 8.8, 8.0)
    steps_anim.append([a2.shape_id, p2.shape_id])

    # Click 3: Auth Hub <-> Key Vault <-> Entra Token Endpoint
    a3 = add_step_arrow(slide, 8.35, 3.07, 3.05, 0.42, "3. Fetch Client Secret / FIC from Key Vault", KV_PURPLE, "right")
    a3b = add_step_arrow(slide, 5.1, 3.07, 3.15, 0.42, "3b. Back-channel /token code exchange", AZURE_BLUE, "left")
    steps_anim.append([a3.shape_id, a3b.shape_id])

    # Click 4: Auth Hub -> SeaTec & USJobs JWT + RBAC
    a4 = add_step_arrow(slide, 1.9, 3.65, 3.05, 0.42, "4. Validate tid · Mint JWT + RBAC Role", SEATEC_TEAL, "left")
    p4 = add_card(
        slide,
        5.15,
        3.62,
        4.6,
        0.5,
        "Minimal Claims: oid, email, name, role (Zero SSN/DOB from Entra)",
        ["SeaTec: student/instructor/conted-staff · USJobs: candidate/employer"],
        WHITE,
        SEATEC_BORDER,
        SEATEC_TEAL,
        SLATE,
        8.6,
        8.0,
    )
    steps_anim.append([a4.shape_id, p4.shape_id])

    # Click 5: Lifecycle & Alumni Guardrail
    p5 = add_card(
        slide,
        0.45,
        4.25,
        12.43,
        0.72,
        "5. Lifecycle Safeguards: Noncredit CE Fallback + Alumni Personal-Email Link",
        [
            "• Noncredit CE students: If .edu Entra ID is delayed/not issued, verified invite fallback onboards Day 1 while Entra SSO stays primary for eligible accounts.",
            "• Alumni career continuity: Graduating students link a personal email in usjobs.site before .edu expiry so WIOA Q2/Q4 employment follow-ups never break.",
        ],
        USJOBS_LIGHT,
        USJOBS_BORDER,
        USJOBS_AMBER,
        NAVY,
        9.2,
        8.4,
    )
    steps_anim.append([p5.shape_id])

    # Bottom 3 Executive Summary Cards (always visible)
    add_card(
        slide,
        0.4,
        5.52,
        4.05,
        1.55,
        "Pros (Why SC IT + Students Benefit)",
        [
            "• Zero SC passwords stored by CloudBaud / Supabase",
            "• Honors SC MFA, Conditional Access & Sign-In Logs",
            "• Instant access revocation when disabled in Entra",
            "• Single sign-in across SeaTec LMS & usjobs.site",
        ],
        SEATEC_LIGHT,
        SEATEC_BORDER,
        SEATEC_TEAL,
        NAVY,
        9.8,
        8.4,
    )
    add_card(
        slide,
        4.64,
        5.52,
        4.05,
        1.55,
        "Cons & FERPA Risk Mitigations",
        [
            "• Noncredit .edu gap → Verified invite / External ID fallback",
            "• Post-grad .edu expiry → Pre-grad personal email link",
            "• FERPA exposure → Minimal OIDC claims; SC owns all data",
            "• Secret expiry → Key Vault + FIC or 12-mo rotation SLA",
        ],
        RED_LIGHT,
        RED_BORDER,
        RED_DARK,
        NAVY,
        9.8,
        8.4,
    )
    add_card(
        slide,
        8.88,
        5.52,
        4.05,
        1.55,
        "Asks to SC IT Tomorrow (Dec 15)",
        [
            "1. Confirm noncredit CE .edu provisioning timeline",
            "2. Assign IT owner for Dev OIDC App Registration",
            "3. Allow callbacks: seattle-technical.com/auth/callback",
            "   and usjobs.site/auth/callback (Dev by Dec 22)",
        ],
        AZURE_LIGHT,
        AZURE_BORDER,
        AZURE_BLUE,
        NAVY,
        9.8,
        8.4,
    )

    add_footer(slide, 1)
    add_click_animations(slide, steps_anim)


def build_slide_2_graph(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_header(
        slide,
        "Request 2 · Consuming Microsoft Graph API in seattle-technical.com & usjobs.site",
        "Animated 5-Step Server-Proxy Call Flow  |  Azure Key Vault Client Secret  |  Phased Least-Privilege Delegated Scopes",
        "DEC 15 · REQUEST 2",
    )

    # 4 Architecture Columns
    cols = [
        (0.4, "1. SeaTec & USJobs UI", "Triggers schedule sync,\nTeams links, or interviews", SEATEC_LIGHT, SEATEC_BORDER, SEATEC_TEAL),
        (3.55, "2. Server-Side Graph Proxy", "Netlify Functions / API\nZero Graph tokens in browser", AZURE_LIGHT, AZURE_BORDER, AZURE_BLUE),
        (6.8, "3. Entra Token + Key Vault", "App Secret in Azure Key Vault\nDelegated OBO · Consent Check", KV_LIGHT, KV_BORDER, KV_PURPLE),
        (9.95, "4. Microsoft Graph v1.0", "Profile · Outlook Calendar\nTeams Meetings · OneDrive", USJOBS_LIGHT, USJOBS_BORDER, USJOBS_AMBER),
    ]
    for left, title, sub, fill, brd, t_rgb in cols:
        add_card(
            slide,
            left,
            1.02,
            2.95,
            0.72,
            title=title,
            body_lines=[sub],
            fill_rgb=fill,
            border_rgb=brd,
            title_rgb=t_rgb,
            body_rgb=SLATE,
            title_size=10.2,
            body_size=8.4,
            align=PP_ALIGN.CENTER,
        )
        lane = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE, Inches(left + 1.46), Inches(1.78), Inches(0.03), Inches(2.85)
        )
        lane.fill.solid()
        lane.fill.fore_color.rgb = BORDER
        lane.line.fill.background()

    # Red guardrail bar (always visible)
    gb = add_card(
        slide,
        0.4,
        4.68,
        12.53,
        0.34,
        title="",
        body_lines=["EXPLICITLY OUT OF SCOPE (NEVER REQUESTED): Directory.ReadWrite.All  ·  Mail.Read  ·  Files.ReadWrite.All  ·  Tenant-Wide Application Permissions"],
        fill_rgb=RED_LIGHT,
        border_rgb=RED_BORDER,
        body_rgb=RED_DARK,
        body_size=8.8,
        rounded=False,
        align=PP_ALIGN.CENTER,
    )
    gb.text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE

    steps_anim = []

    # Click 1
    a1 = add_step_arrow(slide, 1.9, 1.92, 3.05, 0.42, "1. User action (Supabase JWT only)", SEATEC_TEAL, "right")
    p1 = add_card(slide, 0.45, 1.89, 1.35, 0.48, "Browser", ["No Graph secret"], WHITE, SEATEC_BORDER, SEATEC_TEAL, SLATE, 8.6, 8.0)
    steps_anim.append([a1.shape_id, p1.shape_id])

    # Click 2
    a2 = add_step_arrow(slide, 5.1, 2.46, 3.15, 0.42, "2. Proxy reads Key Vault Secret → OBO", KV_PURPLE, "right")
    p2 = add_card(slide, 8.4, 2.43, 1.45, 0.48, "Key Vault", ["App Secret / Cert"], WHITE, KV_BORDER, KV_PURPLE, SLATE, 8.6, 8.0)
    steps_anim.append([a2.shape_id, p2.shape_id])

    # Click 3
    a3 = add_step_arrow(slide, 5.1, 3.02, 3.15, 0.42, "3. Scoped Delegated Access Token", AZURE_BLUE, "left")
    steps_anim.append([a3.shape_id])

    # Click 4
    a4 = add_step_arrow(slide, 8.35, 3.55, 3.1, 0.44, "4. Graph v1.0: User.Read · Calendar · Teams", USJOBS_AMBER, "right")
    p4 = add_card(
        slide,
        11.55,
        3.48,
        1.35,
        0.58,
        "Workloads",
        ["Profile, Cal,", "Teams, Picker"],
        WHITE,
        USJOBS_BORDER,
        USJOBS_AMBER,
        SLATE,
        8.5,
        7.8,
    )
    steps_anim.append([a4.shape_id, p4.shape_id])

    # Click 5
    p5 = add_card(
        slide,
        0.45,
        4.10,
        12.43,
        0.50,
        "5. Audit & Graceful Degradation: Every proxy call logged to saas.events; deferred Tier 1/2 scopes fall back cleanly to .ics calendar invites & platform email.",
        [],
        AZURE_LIGHT,
        AZURE_BORDER,
        AZURE_BLUE,
        NAVY,
        8.8,
        8.2,
    )
    steps_anim.append([p5.shape_id])

    # Bottom Panels
    add_card(
        slide,
        0.4,
        5.12,
        6.55,
        1.95,
        "Phased Least-Privilege Delegated Scopes",
        [
            "• Tier 0 (Day-1): openid, profile, email, User.Read — Verified SC profile & tenant check",
            "• Tier 1 (High Value): Calendars.ReadWrite + OnlineMeetings.ReadWrite — Cohort 1 schedule",
            "  (Mon/Fri 6–7 PM Online, Wed 1716 Harvard Ave, 4×75m labs) & Teams meeting URLs",
            "• Tier 2 (Optional): Files.Read.Selected (OneDrive capstone picker), Mail.Send (user-triggered",
            "  employer follow-up on usjobs.site), Team.ReadBasic.All (cohort Teams link)",
        ],
        SOFT_BG,
        BORDER,
        NAVY,
        SLATE,
        9.8,
        8.4,
    )
    add_card(
        slide,
        7.12,
        5.12,
        5.81,
        1.95,
        "Meaningful Integration Value (SeaTec & USJobs)",
        [
            "• seattle-technical.com: Zero manual calendar entry for 24-week cohort; 1-click Teams",
            "  links for lectures & office hours; frictionless OneDrive capstone submission.",
            "• usjobs.site: Verified Seattle Central CE cohort badge for employers; automated mock",
            "  interview & employer review calendar invites; supports WIOA placement tracking.",
            "• Ask Tomorrow: Approve Tier 0 immediately & confirm Admin Consent path for Tier 1.",
        ],
        SEATEC_LIGHT,
        SEATEC_BORDER,
        SEATEC_TEAL,
        NAVY,
        9.8,
        8.4,
    )

    add_footer(slide, 2)
    add_click_animations(slide, steps_anim)


def build_slide_3_landing_zone(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_header(
        slide,
        "Request 3 · Azure Landing Zone: Management Group, Key Vault Secrets & Terraform IaC",
        "Animated 5-Layer Build-Up  |  Phase A Dev/Test Curriculum Build  |  Phase B Student Bootcamp Lab Subscriptions",
        "DEC 15 · REQUEST 3",
    )

    # Outer SC Tenant Boundary (always visible)
    tenant = add_card(
        slide,
        0.4,
        1.00,
        8.85,
        6.06,
        "Seattle Colleges Microsoft Entra Tenant — Isolated Cloud Academy Landing Zone",
        [],
        SOFT_BG,
        AZURE_BLUE,
        NAVY,
        SLATE,
        10.2,
        8.5,
    )
    tenant.line.width = Pt(1.8)

    # Air-gapped banner (always visible)
    ag = add_card(
        slide,
        0.58,
        1.36,
        8.49,
        0.34,
        title="",
        body_lines=["AIR-GAPPED NETWORKING: Zero VNet Peering, Zero ExpressRoute, Zero Route to Campus Prod or ctcLink"],
        fill_rgb=RED_LIGHT,
        border_rgb=RED_BORDER,
        body_rgb=RED_DARK,
        body_size=8.6,
        rounded=False,
        align=PP_ALIGN.CENTER,
    )
    ag.text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE

    # Right Rail: Track Budgets + Contingency (always visible)
    add_card(
        slide,
        9.42,
        1.00,
        3.51,
        3.55,
        "4 Bootcamps · $250/Student Lab Cap",
        [
            "• Platforms Eng (AZ-104 / N10-009):",
            "  VNets, B2s VMs, Storage (<$120/stu)",
            "• AI + Data (AI-300 / DP-600):",
            "  AI Foundry, Fabric F2 (<$180/stu)",
            "• Full-Stack Development:",
            "  App Service B1, Postgres (<$90/stu)",
            "• Cybersecurity (SC-500 / SY0-801):",
            "  Sentinel, Defender, Key Vault (<$160/stu)",
            "",
            "All 4 tracks fit comfortably inside C6951",
            "$250/student lab materials budget.",
        ],
        SEATEC_LIGHT,
        SEATEC_BORDER,
        SEATEC_TEAL,
        NAVY,
        9.8,
        8.4,
    )
    add_card(
        slide,
        9.42,
        4.68,
        3.51,
        2.38,
        "Sprint 0/1 Asks & Contingency",
        [
            "1. Provision SUB-CE-SeaTec-DevTest-Build",
            "   under EES Dev/Test by Dec 22.",
            "2. Confirm Azure for Students ($100 free)",
            "   + managed Cohort sub hybrid model.",
            "3. Fallback: If SC EES takes 2–3 wks,",
            "   CloudBaud authors Terraform/Bicep labs",
            "   in isolated sandbox & deploys cleanly",
            "   once SC subscription is ready.",
        ],
        USJOBS_LIGHT,
        USJOBS_BORDER,
        USJOBS_AMBER,
        NAVY,
        9.8,
        8.4,
    )

    steps_anim = []

    # Click 1: Layer 1 — Management Group & Azure Policy
    mg = add_card(
        slide,
        0.58,
        1.80,
        8.49,
        1.02,
        "Layer 1 · Management Group: MG-SeattleColleges-CE-Bootcamps (Governance Root)",
        [
            "• Azure Policy Region Allowlist: westus2, westus3 only  |  SKU Denylist: Block GPU, M-Series & ExpressRoute",
            "• Mandatory Resource Tags: program=C6951, cohort=2027Q2, track, owner  |  Defender for Cloud baseline",
        ],
        AZURE_LIGHT,
        AZURE_BORDER,
        AZURE_BLUE,
        NAVY,
        9.6,
        8.4,
    )
    steps_anim.append([mg.shape_id])

    # Click 2: Layer 2 — Terraform IaC + Azure Key Vault Secrets
    tf_box = add_card(
        slide,
        0.58,
        2.92,
        4.15,
        1.22,
        "Layer 2a · Terraform IaC & GitHub OIDC",
        [
            "• Reusable TF modules per track + industry context",
            "• GitHub Actions OIDC Federated Creds (no static SP keys)",
            "• Remote tfstate in encrypted Azure Storage + state lock",
            "• Automated cohort provisioning & 14-day terraform destroy",
        ],
        TF_LIGHT,
        TF_BORDER,
        TF_INDIGO,
        NAVY,
        9.5,
        8.2,
    )
    kv_box = add_card(
        slide,
        4.92,
        2.92,
        4.15,
        1.22,
        "Layer 2b · Azure Key Vault (Secret Store)",
        [
            "• Vault: kv-seatec-platform-secrets (RBAC + Soft Delete)",
            "• Stores Entra OIDC Client Secrets, Graph Proxy creds,",
            "  Supabase service keys & ephemeral lab connection strings",
            "• Zero secrets in Git/TF state; 12-month rotation alerts",
        ],
        KV_LIGHT,
        KV_BORDER,
        KV_PURPLE,
        NAVY,
        9.5,
        8.2,
    )
    steps_anim.append([tf_box.shape_id, kv_box.shape_id])

    # Click 3: Layer 3 — Phase A Dev/Test Subscription
    sub_a = add_card(
        slide,
        0.58,
        4.24,
        4.15,
        1.78,
        "Layer 3 · Phase A: Curriculum Build Sub",
        [
            "SUB-CE-SeaTec-DevTest-Build (Enterprise Dev/Test)",
            "• Window: Dec 2026 – Mar 2027 (Pre-Launch)",
            "• Users: CloudBaud engineers + SC faculty reviewers",
            "• Author & smoke-test 4 tracks × 5 industry labs",
            "• Nightly 11:00 PM PT auto-shutdown + $1,500 cap",
        ],
        AZURE_LIGHT,
        AZURE_BORDER,
        AZURE_BLUE,
        NAVY,
        9.5,
        8.2,
    )
    steps_anim.append([sub_a.shape_id])

    # Click 4: Layer 4 — Phase B Student Bootcamp Subscriptions
    sub_b = add_card(
        slide,
        4.92,
        4.24,
        4.15,
        1.78,
        "Layer 4 · Phase B: Student Bootcamp Subs",
        [
            "Azure for Students ($100) + SUB-CE-Cohort-2027Q2-<Track>",
            "• Window: Apr 5 – Sep 17, 2027 (Cohort 1)",
            "• Per-Student RG (RG-Student-01..25) via Terraform",
            "• Contributor RBAC on own RG only (zero cross-access)",
            "• Automated RG wipe 14 days post-cohort completion",
        ],
        SEATEC_LIGHT,
        SEATEC_BORDER,
        SEATEC_TEAL,
        NAVY,
        9.5,
        8.2,
    )
    steps_anim.append([sub_b.shape_id])

    # Click 5: Layer 5 — Cost Guardrails & Telemetry
    cost_bar = add_card(
        slide,
        0.58,
        6.12,
        8.49,
        0.78,
        "Layer 5 · Automated Cost Guardrails, Budget Webhooks & Observability",
        [
            "Azure Budgets alert at 50% / 75% / 90% / 100%  ·  Automation Runbook disables non-exempt VMs at $250/student cap",
            "Central Log Analytics + SC IT Read-Only Cost & Security Dashboard (zero blind spots)",
        ],
        WHITE,
        AZURE_BLUE,
        NAVY,
        SLATE,
        9.2,
        8.3,
    )
    steps_anim.append([cost_bar.shape_id])

    add_footer(slide, 3)
    add_click_animations(slide, steps_anim)


def main():
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)

    build_slide_1_federation(prs)
    build_slide_2_graph(prs)
    build_slide_3_landing_zone(prs)

    prs.save(str(OUTPUT_PATH))
    print(f"Generated: {OUTPUT_PATH}")

    # Validate reload and timing XML presence
    reloaded = Presentation(str(OUTPUT_PATH))
    p_timing = f"{{{P_NS}}}timing"
    print(f"Validated slides: {len(reloaded.slides)}")
    for idx, s in enumerate(reloaded.slides, start=1):
        t = s._element.find(p_timing)
        bld = t.find(f"{{{P_NS}}}bldLst") if t is not None else None
        count = len(bld) if bld is not None else 0
        print(f"  Slide {idx}: timing={'yes' if t is not None else 'no'}, animated_shapes={count}")


if __name__ == "__main__":
    main()
