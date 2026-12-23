#!/usr/bin/env python3
"""
Generate a polished 16:9 PowerPoint deck (.pptx) for the Great Learning
(JHU-AI Engineering) Mentor Demo Session, matching the 4-step DEMO STRUCTURE
(40 min core: 2 min Intro + 5 min Presentation + 3 min Code Run + 30 min Q&A)
and 5-stage Mentor Journey timeline.

Usage:
    python scripts/generate_gl_demo_pptx.py
"""

from pathlib import Path
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "docs" / "great-learning" / "GL_Mentor_Demo_Deck.pptx"

# Brand palette aligned with the Great Learning demo structure visual
NAVY = RGBColor(0x0B, 0x3D, 0x91)       # Deep Great Learning blue
ROYAL = RGBColor(0x15, 0x57, 0xC0)      # Accent blue
SKY = RGBColor(0xE8, 0xF0, 0xFE)        # Soft blue tint
AMBER = RGBColor(0xF5, 0x9E, 0x0B)      # Great Learning amber/gold accent
AMBER_LIGHT = RGBColor(0xFE, 0xF3, 0xC7)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
BG = RGBColor(0xF4, 0xF6, 0xFA)         # Subtle off-white canvas
INK = RGBColor(0x1E, 0x29, 0x3B)        # Primary dark slate text
MUTED = RGBColor(0x47, 0x55, 0x69)      # Secondary slate text
SUBTLE = RGBColor(0x64, 0x74, 0x8B)
BORDER = RGBColor(0xCB, 0xD5, 0xE1)
CODE_BG = RGBColor(0x0F, 0x17, 0x2A)    # Dark slate code block
CODE_FG = RGBColor(0xE2, 0xE8, 0xF0)
CODE_KW = RGBColor(0x93, 0xC5, 0xFD)
TEAL = RGBColor(0x0D, 0x94, 0x88)
PURPLE = RGBColor(0x6D, 0x28, 0xD9)

FONT = "Calibri"
MONO = "Consolas"

SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)


def set_bg(slide, color=BG):
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_rect(slide, left, top, width, height, fill_color=None, line_color=None, line_pt=1.0, shape_type=MSO_SHAPE.RECTANGLE, radius=None):
    shape = slide.shapes.add_shape(shape_type, left, top, width, height)
    if radius is not None and shape_type == MSO_SHAPE.ROUNDED_RECTANGLE:
        try:
            shape.adjustments[0] = radius
        except Exception:
            pass
    if fill_color is None:
        shape.fill.background()
    else:
        shape.fill.solid()
        shape.fill.fore_color.rgb = fill_color
    if line_color is None:
        shape.line.fill.background()
    else:
        shape.line.color.rgb = line_color
        shape.line.width = Pt(line_pt)
    shape.shadow.inherit = False
    return shape


def add_textbox(slide, left, top, width, height, text="", size=14, color=INK, bold=False, italic=False,
                align=PP_ALIGN.LEFT, valign=MSO_ANCHOR.TOP, font_name=FONT, line_spacing=1.18):
    tb = slide.shapes.add_textbox(left, top, width, height)
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = valign
    tf.margin_left = Inches(0.06)
    tf.margin_right = Inches(0.06)
    tf.margin_top = Inches(0.04)
    tf.margin_bottom = Inches(0.04)
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = line_spacing
    run = p.add_run()
    run.text = text
    run.font.name = font_name
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.italic = italic
    run.font.color.rgb = color
    return tb


def add_bullets(slide, left, top, width, height, items, size=13, color=INK, space_after=6, line_spacing=1.2):
    tb = slide.shapes.add_textbox(left, top, width, height)
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.06)
    tf.margin_right = Inches(0.06)
    tf.margin_top = Inches(0.04)
    tf.margin_bottom = Inches(0.04)
    for i, item in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.space_after = Pt(space_after)
        p.line_spacing = line_spacing
        if isinstance(item, tuple):
            lead, rest = item
            r0 = p.add_run()
            r0.text = "•  " + lead + " "
            r0.font.name = FONT
            r0.font.size = Pt(size)
            r0.font.bold = True
            r0.font.color.rgb = NAVY
            r1 = p.add_run()
            r1.text = rest
            r1.font.name = FONT
            r1.font.size = Pt(size)
            r1.font.color.rgb = color
        else:
            r = p.add_run()
            r.text = "•  " + item
            r.font.name = FONT
            r.font.size = Pt(size)
            r.font.color.rgb = color
    return tb


def add_header(slide, badge_text, subtitle_text=None, right_tag="Great Learning · JHU-AIE"):
    # Amber vertical bar + Navy ribbon matching the uploaded image
    add_rect(slide, Inches(0.0), Inches(0.32), Inches(0.14), Inches(0.56), fill_color=AMBER)
    add_rect(slide, Inches(0.14), Inches(0.32), Inches(5.8), Inches(0.56), fill_color=NAVY)
    add_textbox(
        slide, Inches(0.32), Inches(0.32), Inches(5.5), Inches(0.56),
        badge_text.upper(), size=19, color=WHITE, bold=True, valign=MSO_ANCHOR.MIDDLE
    )
    add_textbox(
        slide, Inches(8.6), Inches(0.34), Inches(4.2), Inches(0.32),
        right_tag, size=11, color=NAVY, bold=True, align=PP_ALIGN.RIGHT
    )
    add_textbox(
        slide, Inches(8.6), Inches(0.62), Inches(4.2), Inches(0.24),
        "POWER AHEAD  |  MENTOR DEMO", size=8.5, color=SUBTLE, bold=True, align=PP_ALIGN.RIGHT
    )
    if subtitle_text:
        add_textbox(
            slide, Inches(0.55), Inches(1.02), Inches(12.2), Inches(0.36),
            subtitle_text, size=13, color=MUTED, italic=False
        )


def add_footer(slide, page_num, total_pages=9, label="Jishnu Nath · Principal AI & Cloud Architect · CloudBaud"):
    add_rect(slide, Inches(0.55), Inches(7.0), Inches(12.23), Inches(0.015), fill_color=BORDER)
    add_textbox(slide, Inches(0.55), Inches(7.05), Inches(9.5), Inches(0.32), label, size=9.5, color=SUBTLE)
    add_textbox(
        slide, Inches(10.8), Inches(7.05), Inches(1.98), Inches(0.32),
        f"{page_num} / {total_pages}", size=9.5, color=SUBTLE, bold=True, align=PP_ALIGN.RIGHT
    )


def add_notes(slide, text):
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = text


def build_deck():
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    blank = prs.slide_layouts[6]

    # ── SLIDE 1: TITLE ──────────────────────────────────────────────────────────
    s1 = prs.slides.add_slide(blank)
    set_bg(s1, NAVY)
    add_rect(s1, Inches(0), Inches(0), Inches(0.28), SLIDE_H, fill_color=AMBER)
    add_rect(s1, Inches(9.4), Inches(0), Inches(3.933), SLIDE_H, fill_color=RGBColor(0x09, 0x31, 0x76))

    # Pill
    pill = add_rect(s1, Inches(0.85), Inches(1.1), Inches(4.5), Inches(0.42), fill_color=AMBER, shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.4)
    add_textbox(s1, Inches(0.85), Inches(1.1), Inches(4.5), Inches(0.42),
                "GREAT LEARNING  ·  JHU-AI ENGINEERING", size=11, color=NAVY, bold=True,
                align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    add_textbox(s1, Inches(0.85), Inches(1.85), Inches(8.1), Inches(1.7),
                "Production RAG &\nAgentic AI Systems", size=44, color=WHITE, bold=True, line_spacing=1.08)
    add_textbox(s1, Inches(0.85), Inches(3.75), Inches(7.9), Inches(0.95),
                "Mentor Demo Session — Conceptual Architecture, Multi-Cloud Tool Stack\n(Azure & AWS), Hands-On LangGraph Walkthrough & Technical Q&A",
                size=16, color=RGBColor(0xDB, 0xEA, 0xFE), line_spacing=1.35)

    add_rect(s1, Inches(0.85), Inches(5.15), Inches(3.2), Inches(0.04), fill_color=AMBER)
    add_textbox(s1, Inches(0.85), Inches(5.4), Inches(7.5), Inches(0.4),
                "Jishnu Nath", size=19, color=WHITE, bold=True)
    add_textbox(s1, Inches(0.85), Inches(5.82), Inches(7.5), Inches(0.6),
                "Principal AI & Cloud Architect  ·  CloudBaud\nCertificate Program in AI & Agentic AI Engineering (14 Weeks)",
                size=12.5, color=RGBColor(0xBF, 0xDB, 0xFE), line_spacing=1.3)

    # Right summary panel
    add_textbox(s1, Inches(9.85), Inches(1.4), Inches(3.0), Inches(0.4),
                "SESSION FORMAT", size=12, color=AMBER, bold=True)
    steps_summary = [
        ("01", "2 mins", "Introduction"),
        ("02", "5 mins", "Presentation (Concept)"),
        ("03", "3 mins", "Code Run-through"),
        ("04", "30 mins", "Q&A (10 Questions)"),
    ]
    y = 2.0
    for num, dur, lbl in steps_summary:
        add_rect(s1, Inches(9.85), Inches(y), Inches(2.95), Inches(0.88),
                 fill_color=RGBColor(0x13, 0x45, 0x99), shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.14)
        add_textbox(s1, Inches(10.02), Inches(y + 0.1), Inches(1.2), Inches(0.3),
                    f"STEP {num}", size=10, color=AMBER, bold=True)
        add_textbox(s1, Inches(11.3), Inches(y + 0.1), Inches(1.35), Inches(0.3),
                    dur, size=10.5, color=WHITE, bold=True, align=PP_ALIGN.RIGHT)
        add_textbox(s1, Inches(10.02), Inches(y + 0.42), Inches(2.6), Inches(0.36),
                    lbl, size=13, color=WHITE, bold=True)
        y += 1.05

    add_textbox(s1, Inches(9.85), Inches(6.3), Inches(2.95), Inches(0.4),
                "Total Core Demo: 40 Minutes", size=11, color=RGBColor(0xDB, 0xEA, 0xFE),
                bold=True, align=PP_ALIGN.CENTER)

    add_notes(s1, (
        "TIMING: Pause on Slide 1 while joining and greeting the panel (0:00).\n"
        "Target total session: 35–45 minutes (40 min core structure).\n"
        "Quick sanity check before starting: pre-written code file open in IDE/terminal, font size bumped."
    ))

    # ── SLIDE 2: DEMO STRUCTURE ─────────────────────────────────────────────────
    s2 = prs.slides.add_slide(blank)
    set_bg(s2, BG)
    add_header(s2, "Demo Structure", "40-minute structured mentor evaluation session across 4 sequential steps.")

    cards = [
        ("STEP 01", "2 mins", "Introduction",
         "Brief intro about yourself,\nAI/cloud delivery experience,\nand mentoring background.", NAVY, False),
        ("STEP 02", "5 mins", "Presentation",
         "Concept — For the conceptual\noverview part, use this slide\ndeck covering architecture\n& Azure/AWS tool stack.", NAVY, False),
        ("STEP 03", "3 mins", "Code run",
         "Code Run-through — Keep\npre-written code handy for\nthe hands-on illustration\npart of the demo.", NAVY, False),
        ("STEP 04", "30 mins", "Q&A",
         "Q&A round — 10 questions\n\n(Questions span all listed\nprogram skill sets, not just\nthe demo topic. Prepare\naccordingly.)", NAVY, True),
    ]

    cx = 0.55
    cw = 2.86
    gap = 0.26
    for step, dur, heading, body, hdr_color, highlight in cards:
        border_col = AMBER if highlight else BORDER
        border_pt = 2.2 if highlight else 1.0
        add_rect(s2, Inches(cx), Inches(1.62), Inches(cw), Inches(4.1),
                 fill_color=WHITE, line_color=border_col, line_pt=border_pt,
                 shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06)
        add_rect(s2, Inches(cx), Inches(1.62), Inches(cw), Inches(1.1),
                 fill_color=hdr_color, shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.1)
        # Flatten bottom corners of header strip
        add_rect(s2, Inches(cx), Inches(2.25), Inches(cw), Inches(0.47), fill_color=hdr_color)

        add_textbox(s2, Inches(cx), Inches(1.74), Inches(cw), Inches(0.32),
                    step, size=11, color=WHITE, bold=True, align=PP_ALIGN.CENTER)
        add_textbox(s2, Inches(cx), Inches(2.04), Inches(cw), Inches(0.48),
                    dur, size=20, color=AMBER, bold=True, align=PP_ALIGN.CENTER)

        # Icon badge circle
        badge_bg = AMBER_LIGHT if highlight else SKY
        badge_fg = AMBER if highlight else NAVY
        add_rect(s2, Inches(cx + cw / 2 - 0.34), Inches(2.96), Inches(0.68), Inches(0.68),
                 fill_color=badge_bg, shape_type=MSO_SHAPE.OVAL)
        icon_char = {"STEP 01": "ID", "STEP 02": "SL", "STEP 03": "</>", "STEP 04": "Q&A"}[step]
        add_textbox(s2, Inches(cx + cw / 2 - 0.34), Inches(2.96), Inches(0.68), Inches(0.68),
                    icon_char, size=13, color=badge_fg, bold=True,
                    align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

        add_textbox(s2, Inches(cx + 0.14), Inches(3.78), Inches(cw - 0.28), Inches(0.42),
                    heading, size=17, color=NAVY, bold=True, align=PP_ALIGN.CENTER)
        add_textbox(s2, Inches(cx + 0.18), Inches(4.24), Inches(cw - 0.36), Inches(1.35),
                    body, size=11.5, color=MUTED, align=PP_ALIGN.CENTER, line_spacing=1.28)
        cx += cw + gap

    # Bottom Mentor Journey strip
    add_rect(s2, Inches(0.55), Inches(6.02), Inches(12.23), Inches(0.76),
             fill_color=WHITE, line_color=BORDER, line_pt=0.8,
             shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.08)
    add_textbox(s2, Inches(0.75), Inches(6.14), Inches(2.1), Inches(0.52),
                "MENTOR JOURNEY:", size=10.5, color=NAVY, bold=True, valign=MSO_ANCHOR.MIDDLE)
    phases = [
        ("1. DEMO", ROYAL),
        ("2. REVIEW", AMBER),
        ("3. ONBOARDING", RGBColor(0x02, 0x84, 0xC7)),
        ("4. PREPAREDNESS", NAVY),
        ("5. 1st Cohort", PURPLE),
    ]
    px = 2.85
    for idx, (label, col) in enumerate(phases):
        add_rect(s2, Inches(px), Inches(6.22), Inches(1.75), Inches(0.36),
                 fill_color=col, shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.3)
        add_textbox(s2, Inches(px), Inches(6.22), Inches(1.75), Inches(0.36),
                    label, size=9.5, color=WHITE, bold=True,
                    align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        if idx < len(phases) - 1:
            add_textbox(s2, Inches(px + 1.75), Inches(6.20), Inches(0.22), Inches(0.36),
                        "→", size=12, color=MUTED, bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        px += 1.97

    add_footer(s2, 2)
    add_notes(s2, (
        "This slide mirrors the Great Learning Demo Structure explicitly.\n"
        "Use it to confirm pacing with the reviewer: 2 min intro, 5 min concept deck, 3 min code run, 30 min Q&A (10 questions)."
    ))

    # ── SLIDE 3: STEP 01 - INTRODUCTION (2 mins) ────────────────────────────────
    s3 = prs.slides.add_slide(blank)
    set_bg(s3, BG)
    add_header(s3, "Step 01 · Introduction (2 mins)", "Jishnu Nath — AI & Cloud Architect focused on production systems and applied mentorship.")

    # Left profile card
    add_rect(s3, Inches(0.55), Inches(1.62), Inches(4.0), Inches(5.05),
             fill_color=NAVY, shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.05)
    add_rect(s3, Inches(1.6), Inches(1.98), Inches(1.9), Inches(0.06), fill_color=AMBER)
    add_textbox(s3, Inches(0.85), Inches(2.25), Inches(3.4), Inches(0.55),
                "Jishnu Nath", size=24, color=WHITE, bold=True, align=PP_ALIGN.CENTER)
    add_textbox(s3, Inches(0.85), Inches(2.82), Inches(3.4), Inches(0.55),
                "Principal AI & Cloud Architect\nCloudBaud", size=13,
                color=RGBColor(0xDB, 0xEA, 0xFE), align=PP_ALIGN.CENTER, line_spacing=1.25)
    add_rect(s3, Inches(0.95), Inches(3.6), Inches(3.2), Inches(0.02), fill_color=RGBColor(0x3B, 0x82, 0xF6))
    add_textbox(s3, Inches(0.9), Inches(3.88), Inches(3.3), Inches(2.2),
                "•  Multi-cloud AI delivery\n    (Azure & AWS)\n\n"
                "•  RAG, LLMOps & multi-agent\n    orchestration in production\n\n"
                "•  Hands-on teaching & executive\n    architecture mentoring",
                size=12.5, color=WHITE, line_spacing=1.28)

    # Right 3 pillars
    pillars = [
        ("01  Enterprise AI & Cloud Architecture",
         "Designing end-to-end ML, RAG, and agentic platforms across Microsoft Azure (AI Foundry, AI Search, OpenAI, AKS) and AWS (Bedrock, SageMaker, Step Functions, Glue)."),
        ("02  Production MLOps & LLMOps Rigor",
         "Moving prototypes past PoC with experiment tracking (MLflow), CI/CD pipelines, drift monitoring, structured evaluations, and safety guardrails."),
        ("03  Flipped-Classroom Mentorship Style",
         "Guiding 20–25 learners through practical weekend sessions: clear mental models first, real trade-offs, runnable code, and structured debugging."),
    ]
    py = 1.62
    for title, desc in pillars:
        add_rect(s3, Inches(4.92), Inches(py), Inches(7.86), Inches(1.52),
                 fill_color=WHITE, line_color=BORDER, line_pt=1.0,
                 shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06)
        add_rect(s3, Inches(4.92), Inches(py), Inches(0.1), Inches(1.52), fill_color=AMBER)
        add_textbox(s3, Inches(5.24), Inches(py + 0.2), Inches(7.3), Inches(0.36),
                    title, size=15, color=NAVY, bold=True)
        add_textbox(s3, Inches(5.24), Inches(py + 0.62), Inches(7.3), Inches(0.75),
                    desc, size=12.5, color=MUTED, line_spacing=1.32)
        py += 1.76

    add_footer(s3, 3)
    add_notes(s3, (
        "TIMING: 2:00 MAX (keep crisp!).\n"
        "Script cue:\n"
        "• Hi everyone, I'm Jishnu Nath, Principal AI & Cloud Architect at CloudBaud.\n"
        "• My background spans enterprise data/analytics (dating back to Microsoft Finance data mining) through modern Azure & AWS cloud AI engineering.\n"
        "• Today I build production RAG, MLOps/LLMOps, and agentic systems — focusing on getting teams past demos to reliable, evaluated production workflows.\n"
        "• For mentoring, I love the flipped-classroom format: tie theory straight to cloud architecture trade-offs and runnable code."
    ))

    # ── SLIDE 4: STEP 02 - CONCEPT OVERVIEW (5 mins) ────────────────────────────
    s4 = prs.slides.add_slide(blank)
    set_bg(s4, BG)
    add_header(s4, "Step 02 · Presentation (5 mins)", "Conceptual Overview: Evolution from Basic RAG to Evaluated Agentic AI.")

    stages = [
        ("1", "INGEST & INDEX", "Docs, DBs & streams\n→ chunking & metadata\n→ vector + keyword index", ROYAL),
        ("2", "HYBRID RETRIEVAL", "Semantic + BM25 search\n→ reranking & filtering\n→ grounded context window", TEAL),
        ("3", "AGENT ORCHESTRATION", "Planner + tool routing\n(LangGraph / CrewAI / MCP)\n→ retries & state memory", NAVY),
        ("4", "EVAL & GUARDRAILS", "Groundedness & latency\n→ PII / safety moderation\n→ drift & trace logging", AMBER),
    ]
    sx = 0.55
    sw = 2.82
    for idx, (num, title, desc, col) in enumerate(stages):
        add_rect(s4, Inches(sx), Inches(1.88), Inches(sw), Inches(2.55),
                 fill_color=WHITE, line_color=col, line_pt=1.8,
                 shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06)
        add_rect(s4, Inches(sx), Inches(1.88), Inches(sw), Inches(0.62), fill_color=col)
        add_textbox(s4, Inches(sx + 0.14), Inches(1.88), Inches(sw - 0.28), Inches(0.62),
                    f"{num}.  {title}", size=11.5, color=WHITE if col != AMBER else NAVY,
                    bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_textbox(s4, Inches(sx + 0.18), Inches(2.74), Inches(sw - 0.36), Inches(1.45),
                    desc, size=12.5, color=INK, align=PP_ALIGN.CENTER, line_spacing=1.42)
        if idx < 3:
            add_textbox(s4, Inches(sx + sw + 0.02), Inches(2.92), Inches(0.28), Inches(0.42),
                        "▶", size=14, color=NAVY, bold=True, align=PP_ALIGN.CENTER)
        sx += sw + 0.32

    # Key distinction strip
    add_rect(s4, Inches(0.55), Inches(4.82), Inches(6.0), Inches(1.82),
             fill_color=WHITE, line_color=BORDER, line_pt=1.0,
             shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06)
    add_textbox(s4, Inches(0.8), Inches(5.0), Inches(5.5), Inches(0.32),
                "STANDARD RAG (Linear Pipeline)", size=12, color=ROYAL, bold=True)
    add_bullets(s4, Inches(0.8), Inches(5.38), Inches(5.5), Inches(1.1), [
        "Fixed sequence: Retrieve → Prompt → Generate",
        "Fast, predictable latency and lower token cost",
        "Fails on multi-hop questions or stale external state",
    ], size=11.8, space_after=4)

    add_rect(s4, Inches(6.78), Inches(4.82), Inches(6.0), Inches(1.82),
             fill_color=WHITE, line_color=AMBER, line_pt=1.5,
             shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06)
    add_textbox(s4, Inches(7.03), Inches(5.0), Inches(5.5), Inches(0.32),
                "AGENTIC RAG (Stateful Control Loop)", size=12, color=NAVY, bold=True)
    add_bullets(s4, Inches(7.03), Inches(5.38), Inches(5.5), Inches(1.1), [
        "Dynamic routing: grades docs, rewrites queries, calls tools",
        "Supports human-in-the-loop approvals & bounded retries",
        "Requires strict step limits, evals & observability traces",
    ], size=11.8, space_after=4)

    add_footer(s4, 4)
    add_notes(s4, (
        "TIMING: ~2 mins on this slide (total Step 02 = 5 mins across Slides 4–6).\n"
        "Emphasize the engineering trade-off: don't default to an agent when a linear hybrid RAG pipeline meets the SLA.\n"
        "Use LangGraph/CrewAI when you genuinely need conditional branching, query rewriting, tool execution, or approval gates."
    ))

    # ── SLIDE 5: STEP 02 - MULTI-CLOUD STACK MAPPING ────────────────────────────
    s5 = prs.slides.add_slide(blank)
    set_bg(s5, BG)
    add_header(s5, "Step 02 · Cloud Tool Stack", "JHU-AIE Stack Mapping: 12 Azure Services ↔ 17 AWS Services + Cross-Cloud LLMOps.")

    rows = [
        ("Layer", "Microsoft Azure (12 Services)", "Amazon Web Services (17 Services)", "Cross-Cloud"),
        ("Data & Storage",
         "Azure Data Factory · Azure Blob Storage",
         "AWS Glue · Amazon S3",
         "Lineage & metadata"),
        ("Core ML & Serving",
         "Azure ML Studio · Azure Kubernetes (AKS) · Azure Functions",
         "Amazon SageMaker · Model Registry · Endpoints",
         "MLflow"),
        ("CI/CD & Orchestration",
         "Azure DevOps",
         "CodePipeline · CodeBuild · SageMaker Pipelines · Step Functions · EventBridge",
         "GitOps & IaC"),
        ("Monitoring & Drift",
         "Azure Monitor",
         "SageMaker Model Monitor · Amazon CloudWatch",
         "Traces & SLAs"),
        ("GenAI, RAG & Agents",
         "Azure AI Foundry · Azure OpenAI · Azure AI Search",
         "Amazon Bedrock · Knowledge Bases · Bedrock Agents · OpenSearch · API Gateway · Lambda",
         "LangGraph · CrewAI · MCP"),
        ("Evals & Guardrails",
         "Azure AI Studio Evaluations · Azure Content Safety",
         "Bedrock Guardrails · Model Eval / CloudWatch",
         "Offline + online evals"),
    ]

    table_shape = s5.shapes.add_table(len(rows), 4, Inches(0.55), Inches(1.62), Inches(12.23), Inches(4.55))
    table = table_shape.table
    col_widths = [Inches(2.15), Inches(3.85), Inches(4.38), Inches(1.85)]
    for i, w in enumerate(col_widths):
        table.columns[i].width = w

    for r_idx, row in enumerate(rows):
        for c_idx, val in enumerate(row):
            cell = table.cell(r_idx, c_idx)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.margin_left = Inches(0.1)
            cell.margin_right = Inches(0.1)
            cell.margin_top = Inches(0.06)
            cell.margin_bottom = Inches(0.06)
            cell.fill.solid()
            if r_idx == 0:
                cell.fill.fore_color.rgb = NAVY
            elif r_idx % 2 == 1:
                cell.fill.fore_color.rgb = WHITE
            else:
                cell.fill.fore_color.rgb = SKY
            p = cell.text_frame.paragraphs[0]
            p.alignment = PP_ALIGN.LEFT
            run = p.add_run()
            run.text = val
            run.font.name = FONT
            run.font.size = Pt(11 if r_idx > 0 else 11.5)
            run.font.bold = (r_idx == 0 or c_idx == 0)
            run.font.color.rgb = WHITE if r_idx == 0 else (NAVY if c_idx == 0 else INK)

    add_rect(s5, Inches(0.55), Inches(6.32), Inches(12.23), Inches(0.5),
             fill_color=AMBER_LIGHT, line_color=AMBER, line_pt=1.0,
             shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.12)
    add_textbox(s5, Inches(0.75), Inches(6.32), Inches(11.83), Inches(0.5),
                "Key Takeaway: Architecture patterns stay cloud-agnostic — swap storage, vector index, orchestrator, and safety layer cleanly behind interfaces.",
                size=11.5, color=NAVY, bold=True, valign=MSO_ANCHOR.MIDDLE)

    add_footer(s5, 5)
    add_notes(s5, (
        "TIMING: ~1.5 mins on this slide.\n"
        "Show how you translate the exact same RAG/Agentic architecture across both Azure and AWS.\n"
        "This also primes the Step 04 Q&A round since questions can come from ANY listed program skill."
    ))

    # ── SLIDE 6: STEP 02 - PRODUCTION FAILURE MODES & GUARDRAILS ────────────────
    s6 = prs.slides.add_slide(blank)
    set_bg(s6, BG)
    add_header(s6, "Step 02 · Production Readiness", "Designing past the prototype: 4 failure modes and how we mitigate them.")

    quads = [
        ("01 · Retrieval Misses & Hallucinations", ROYAL,
         ["Hybrid vector + keyword search with metadata filters",
          "Document relevance grading before generation",
          "Strict citation enforcement; refuse when confidence is low"]),
        ("02 · Runaway Agent Loops & Tool Failures", AMBER,
         ["Explicit max-iteration caps & typed tool schemas",
          "Idempotent tool calls with retries and fallback routes",
          "Human-in-the-loop checkpoints for write/mutating actions"]),
        ("03 · Cost, Latency & Context Bloat", TEAL,
         ["Model routing: small models for grading, large for synthesis",
          "Semantic caching & prompt prefix compression",
          "Per-request token budgets and p95 latency SLOs"]),
        ("04 · Safety, Drift & Evaluation Gaps", PURPLE,
         ["Automated eval sets: faithfulness, answer relevance, recall@k",
          "Content Safety / Bedrock Guardrails for PII & prompt injection",
          "Production trace logging + data/model drift alerts"]),
    ]

    positions = [
        (0.55, 1.68), (6.78, 1.68),
        (0.55, 4.30), (6.78, 4.30),
    ]
    for (title, col, bullets), (qx, qy) in zip(quads, positions):
        add_rect(s6, Inches(qx), Inches(qy), Inches(6.0), Inches(2.34),
                 fill_color=WHITE, line_color=BORDER, line_pt=1.0,
                 shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06)
        add_rect(s6, Inches(qx), Inches(qy), Inches(6.0), Inches(0.52), fill_color=col)
        add_textbox(s6, Inches(qx + 0.2), Inches(qy), Inches(5.6), Inches(0.52),
                    title, size=13, color=WHITE if col != AMBER else NAVY,
                    bold=True, valign=MSO_ANCHOR.MIDDLE)
        add_bullets(s6, Inches(qx + 0.2), Inches(qy + 0.68), Inches(5.6), Inches(1.5),
                    bullets, size=12, space_after=7)

    add_footer(s6, 6)
    add_notes(s6, (
        "TIMING: ~1.5 mins (finishes Step 02 at ~7:00 elapsed total).\n"
        "Transition line into Step 03: 'Now let's look at a compact, pre-written LangGraph snippet implementing that exact retrieve → grade → generate/rewrite loop.'"
    ))

    # ── SLIDE 7: STEP 03 - CODE RUN-THROUGH (3 mins) ────────────────────────────
    s7 = prs.slides.add_slide(blank)
    set_bg(s7, BG)
    add_header(s7, "Step 03 · Code Run-through (3 mins)", "Pre-written Agentic RAG graph: Retrieve → Grade → Route (Generate or Rewrite).")

    # Dark code block
    add_rect(s7, Inches(0.55), Inches(1.62), Inches(7.75), Inches(5.06),
             fill_color=CODE_BG, shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.04)
    add_textbox(s7, Inches(0.75), Inches(1.74), Inches(7.35), Inches(0.32),
                "rag_agent_graph.py  (LangGraph + Hybrid Search + Guardrail Gate)", size=10,
                color=AMBER, bold=True, font_name=MONO)

    code_lines = (
        "class AgentState(TypedDict):\n"
        "    question: str\n"
        "    docs: list[str]\n"
        "    grade: str          # 'relevant' | 'rewrite'\n"
        "    attempts: int\n"
        "    answer: str\n\n"
        "def retrieve(state: AgentState) -> dict:\n"
        "    hits = hybrid_search(state['question'], top_k=5)\n"
        "    return {'docs': hits}\n\n"
        "def grade_docs(state: AgentState) -> dict:\n"
        "    score = evaluator_llm.score(state['question'], state['docs'])\n"
        "    return {'grade': 'relevant' if score >= 0.7 else 'rewrite'}\n\n"
        "def route_after_grade(state: AgentState) -> str:\n"
        "    if state['grade'] == 'relevant' or state['attempts'] >= 2:\n"
        "        return 'generate'\n"
        "    return 'rewrite_query'\n\n"
        "g = StateGraph(AgentState)\n"
        "g.add_node('retrieve', retrieve)\n"
        "g.add_node('grade_docs', grade_docs)\n"
        "g.add_node('rewrite_query', rewrite_query)\n"
        "g.add_node('generate', generate_with_guardrails)\n"
        "g.set_entry_point('retrieve')\n"
        "g.add_edge('retrieve', 'grade_docs')\n"
        "g.add_conditional_edges('grade_docs', route_after_grade)\n"
        "g.add_edge('rewrite_query', 'retrieve')\n"
        "g.add_edge('generate', END)\n"
        "app = g.compile()"
    )
    add_textbox(s7, Inches(0.75), Inches(2.12), Inches(7.4), Inches(4.4),
                code_lines, size=10.2, color=CODE_FG, font_name=MONO, line_spacing=1.18)

    # Right pacing checklist
    add_rect(s7, Inches(8.6), Inches(1.62), Inches(4.18), Inches(5.06),
             fill_color=WHITE, line_color=BORDER, line_pt=1.0,
             shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.05)
    add_textbox(s7, Inches(8.86), Inches(1.82), Inches(3.66), Inches(0.36),
                "3-MINUTE WALKTHROUGH PLAN", size=12, color=NAVY, bold=True)

    cues = [
        ("0:00 – 0:45  |  Typed State", "Explain why explicit state (question, docs, grade, attempts) makes agent loops debuggable and testable."),
        ("0:45 – 1:45  |  Conditional Routing", "Walk through `route_after_grade` — bounded retry (`attempts >= 2`) prevents infinite loops and token spikes."),
        ("1:45 – 2:30  |  Cloud Swap", "Point out `hybrid_search` (Azure AI Search / OpenSearch) and `generate_with_guardrails` (Content Safety / Bedrock Guardrails)."),
        ("2:30 – 3:00  |  Run & Verify", "Switch to pre-opened IDE/terminal, run sample query, inspect trace + grounded citations."),
    ]
    cy = 2.34
    for head, txt in cues:
        add_rect(s7, Inches(8.86), Inches(cy), Inches(3.66), Inches(0.95),
                 fill_color=SKY, shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.1)
        add_textbox(s7, Inches(9.0), Inches(cy + 0.08), Inches(3.38), Inches(0.28),
                    head, size=10.5, color=NAVY, bold=True)
        add_textbox(s7, Inches(9.0), Inches(cy + 0.36), Inches(3.38), Inches(0.54),
                    txt, size=10.2, color=MUTED, line_spacing=1.2)
        cy += 1.07

    add_footer(s7, 7)
    add_notes(s7, (
        "TIMING: 3:00 MAX (7:00 → 10:00 elapsed total).\n"
        "Have your runnable notebook/script open in VS Code side-by-side so you can run one query immediately without typing live."
    ))

    # ── SLIDE 8: STEP 04 - Q&A ROUND (30 mins · 10 Questions) ───────────────────
    s8 = prs.slides.add_slide(blank)
    set_bg(s8, BG)
    add_header(s8, "Step 04 · Q&A Round (30 mins)", "10 technical questions spanning all listed JHU-AIE skill sets (~3 mins each).")

    domains = [
        ("1. AIOps / MLOps Lifecycle", "Training pipelines, CI/CD, versioning, A/B rollout, data & concept drift detection"),
        ("2. Cloud Data & Storage", "AWS Glue vs Azure Data Factory; S3 vs Blob Storage; schema & partitioning"),
        ("3. Model Serving & Scaling", "SageMaker Endpoints & Model Registry vs Azure ML Studio, AKS & Functions"),
        ("4. RAG & Hybrid Retrieval", "Chunking strategies, embeddings, BM25 + vector search, reranking, recall@k"),
        ("5. Agentic AI & Frameworks", "LangGraph vs CrewAI, tool calling, MCP, state persistence, human-in-the-loop"),
        ("6. LLMOps, Evals & Safety", "MLflow tracking, groundedness/relevance evals, Content Safety, Bedrock Guardrails"),
    ]
    dx, dy = 0.55, 1.66
    dw, dh = 3.88, 1.92
    for i, (title, body) in enumerate(domains):
        col_idx = i % 3
        row_idx = i // 3
        x = dx + col_idx * (dw + 0.295)
        y = dy + row_idx * (dh + 0.26)
        add_rect(s8, Inches(x), Inches(y), Inches(dw), Inches(dh),
                 fill_color=WHITE, line_color=BORDER, line_pt=1.0,
                 shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06)
        add_rect(s8, Inches(x), Inches(y), Inches(0.1), Inches(dh), fill_color=ROYAL if i < 3 else AMBER)
        add_textbox(s8, Inches(x + 0.24), Inches(y + 0.22), Inches(dw - 0.4), Inches(0.4),
                    title, size=13, color=NAVY, bold=True)
        add_textbox(s8, Inches(x + 0.24), Inches(y + 0.68), Inches(dw - 0.4), Inches(1.05),
                    body, size=11.8, color=MUTED, line_spacing=1.32)

    # Answer framework bar
    add_rect(s8, Inches(0.55), Inches(5.96), Inches(12.23), Inches(0.82),
             fill_color=NAVY, shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.08)
    add_textbox(s8, Inches(0.8), Inches(6.05), Inches(11.7), Inches(0.64),
                "Answer Formula (~2–3 min/question):   1) Direct Principle   →   2) Azure & AWS Equivalent   →   3) Trade-off / Failure Mode   →   4) Production Example",
                size=12.5, color=WHITE, bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    add_footer(s8, 8)
    add_notes(s8, (
        "TIMING: 30:00 (10:00 → 40:00 elapsed total).\n"
        "Questions come from ALL listed program skill sets, not just RAG/Agentic AI.\n"
        "Keep answers crisp and structured: Principle → Cloud Mapping (Azure/AWS) → Trade-off → Concrete example."
    ))

    # ── SLIDE 9: NEXT STEPS / MENTOR JOURNEY ────────────────────────────────────
    s9 = prs.slides.add_slide(blank)
    set_bg(s9, BG)
    add_header(s9, "Mentor Journey · Next Steps", "Sequential onboarding progression from demo evaluation to 1st JHU-AIE cohort.")

    journey = [
        ("DEMO", "Demo session for\n35–45 minutes", ROYAL),
        ("REVIEW", "Demo reviewed by\nthe Academic Team", AMBER),
        ("ONBOARDING", "Contract signing &\nonboarding formalities", RGBColor(0x02, 0x84, 0xC7)),
        ("PREPAREDNESS", "Sequential training plan\nfor your 1st cohort", NAVY),
        ("1st Cohort", "Alignment of your\n1st cohort (14 wks)", PURPLE),
    ]
    # Center connector line
    add_rect(s9, Inches(0.75), Inches(3.75), Inches(11.83), Inches(0.16), fill_color=BORDER)

    jx = 0.55
    jw = 2.3
    for idx, (stage, caption, col) in enumerate(journey):
        add_rect(s9, Inches(jx), Inches(3.75), Inches(jw), Inches(0.16), fill_color=col)
        # Node circle
        add_rect(s9, Inches(jx + jw / 2 - 0.14), Inches(3.69), Inches(0.28), Inches(0.28),
                 fill_color=WHITE, line_color=col, line_pt=3.0, shape_type=MSO_SHAPE.OVAL)
        above = (idx % 2 == 1)
        if above:
            add_textbox(s9, Inches(jx), Inches(2.25), Inches(jw), Inches(0.95),
                        caption, size=12, color=INK, align=PP_ALIGN.CENTER, line_spacing=1.3)
            add_textbox(s9, Inches(jx), Inches(3.2), Inches(jw), Inches(0.36),
                        stage, size=13, color=col, bold=True, align=PP_ALIGN.CENTER)
        else:
            add_textbox(s9, Inches(jx), Inches(4.08), Inches(jw), Inches(0.36),
                        stage, size=13, color=col, bold=True, align=PP_ALIGN.CENTER)
            add_textbox(s9, Inches(jx), Inches(4.5), Inches(jw), Inches(0.95),
                        caption, size=12, color=INK, align=PP_ALIGN.CENTER, line_spacing=1.3)
        jx += jw + 0.18

    add_rect(s9, Inches(0.55), Inches(5.85), Inches(12.23), Inches(0.9),
             fill_color=WHITE, line_color=BORDER, line_pt=1.0,
             shape_type=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06)
    add_textbox(s9, Inches(0.85), Inches(5.98), Inches(11.6), Inches(0.64),
                "Cohort Format:  Flipped Classroom  ·  2-hour Weekend Mentored Learning Sessions  ·  20–25 Learners  ·  14-Week JHU-AIE Certificate (10 CEUs)",
                size=12.5, color=NAVY, bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)

    add_footer(s9, 9)
    add_notes(s9, (
        "Thank the panel for their time and confirm next steps for Academic Team review."
    ))

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    prs.save(str(OUT_PATH))
    print(f"Saved {len(prs.slides)} slides to: {OUT_PATH}")


if __name__ == "__main__":
    build_deck()
