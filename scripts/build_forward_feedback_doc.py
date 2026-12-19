from __future__ import annotations

import html
import json
import re
import sys
from datetime import datetime
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


COLUMNS = [
    ("studentId", "学生ID", 92, "center"),
    ("studentName", "学生姓名", 106, "center"),
    ("lessonNumber", "课次讲数", 88, "center"),
    ("lessonName", "课次名称", 430, "left"),
    ("subject", "科目", 82, "center"),
    ("tutor", "专属辅师", 112, "center"),
    ("attendanceMinutes", "出勤时长（分钟）", 150, "center"),
    ("replayMinutes", "回放观看时长（分钟）", 170, "center"),
    ("completedMinutes", "完课时长（分钟）", 150, "center"),
    ("answeredCount", "答题数", 82, "center"),
    ("correctCount", "答题正确数", 112, "center"),
    ("questionCount", "总题数", 82, "center"),
    ("classAccuracy", "正确率", 94, "center"),
    ("exitScore", "出门测得分", 112, "center"),
    ("exitTotal", "出门测总分", 112, "center"),
    ("exitAccuracy", "出门测正确率", 126, "center"),
]

GROUPS = [
    ("基础情况", 0, 5),
    ("出勤情况", 6, 8),
    ("课堂参与", 9, 12),
    ("课后练习", 13, 15),
]


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    candidates = [
        r"C:\Windows\Fonts\msyhbd.ttc" if bold else r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\simhei.ttf",
        r"C:\Windows\Fonts\simsun.ttc",
    ]
    for item in candidates:
        path = Path(item)
        if path.exists():
            return ImageFont.truetype(str(path), size=size)
    return ImageFont.load_default()


FONT_TITLE = font(20, True)
FONT_SUBTITLE = font(16, True)
FONT_GROUP = font(18, True)
FONT_HEADER = font(14, True)
FONT_CELL = font(13, False)


def text_width(draw: ImageDraw.ImageDraw, value: str, fnt: ImageFont.ImageFont) -> float:
    if not value:
        return 0
    box = draw.textbbox((0, 0), value, font=fnt)
    return box[2] - box[0]


def wrap_chars(
    draw: ImageDraw.ImageDraw,
    value: str,
    fnt: ImageFont.ImageFont,
    max_width: int,
    max_lines: int,
) -> list[str]:
    text = value or "-"
    if text_width(draw, text, fnt) <= max_width:
        return [text]

    lines: list[str] = []
    current = ""
    for char in text:
        if text_width(draw, current + char, fnt) <= max_width:
            current += char
        else:
            if current:
                lines.append(current)
            current = char
            if len(lines) >= max_lines:
                break

    if len(lines) < max_lines and current:
        lines.append(current)
    if len(lines) > max_lines:
        lines = lines[:max_lines]

    consumed = len("".join(lines))
    if consumed < len(text) and lines:
        last = lines[-1]
        while last and text_width(draw, last + "…", fnt) > max_width:
            last = last[:-1]
        lines[-1] = last + "…"
    return lines or ["-"]


def draw_centered(
    draw: ImageDraw.ImageDraw,
    xywh: tuple[int, int, int, int],
    text: str,
    fnt: ImageFont.ImageFont,
    fill: str = "#172b3d",
) -> None:
    x, y, w, h = xywh
    box = draw.textbbox((0, 0), text, font=fnt)
    tw = box[2] - box[0]
    th = box[3] - box[1]
    draw.text((x + (w - tw) / 2, y + (h - th) / 2 - 1), text, font=fnt, fill=fill)


def column_left(index: int) -> int:
    return sum(col[2] for col in COLUMNS[:index])


def draw_cell(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    w: int,
    h: int,
    fill: str,
    outline: str = "#334155",
) -> None:
    draw.rectangle((x, y, x + w, y + h), fill=fill, outline=outline, width=1)


def draw_wrapped_cell(
    draw: ImageDraw.ImageDraw,
    xywh: tuple[int, int, int, int],
    text: str,
    fnt: ImageFont.ImageFont,
    max_lines: int,
    padding: int,
    align: str,
    fill: str = "#172b3d",
) -> None:
    x, y, w, h = xywh
    lines = wrap_chars(draw, text, fnt, max(10, w - padding * 2), max_lines)
    line_height = 17 if max_lines > 1 else 16
    total_height = line_height * len(lines)
    start_y = y + (h - total_height) / 2 - 1
    for idx, line in enumerate(lines):
        if align == "left":
            tx = x + padding
        else:
            tx = x + (w - text_width(draw, line, fnt)) / 2
        draw.text((tx, start_y + idx * line_height), line, font=fnt, fill=fill)


def safe_filename(value: str) -> str:
    return re.sub(r'[\\/:*?"<>|]+', "_", value).strip() or "student"


def render_table_image(entry: dict, source_title: str, image_dir: Path) -> Path | None:
    rows = entry.get("rows") or []
    if not rows:
        return None

    title_h = 72
    group_h = 44
    header_h = 54
    row_h = 42
    width = sum(col[2] for col in COLUMNS)
    height = title_h + group_h + header_h + row_h * len(rows)
    image = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(image)

    draw.rectangle((0, 0, width, title_h), fill="#3ca4eb")
    title_lines = [line.strip() for line in source_title.splitlines() if line.strip()][:2]
    if not title_lines:
        title_lines = ["学情阶段反馈"]
    if len(title_lines) == 1:
        draw_centered(draw, (0, 0, width, title_h), title_lines[0], FONT_TITLE, "#ffffff")
    else:
        draw_centered(draw, (0, 8, width, 30), title_lines[0], FONT_TITLE, "#ffffff")
        draw_centered(draw, (0, 35, width, 28), title_lines[1], FONT_SUBTITLE, "#ffffff")

    top = title_h
    for label, start, end in GROUPS:
        left = column_left(start)
        group_width = column_left(end + 1) - left
        draw_cell(draw, left, top, group_width, group_h, "#9ed2f4", "#18344f")
        draw_centered(draw, (left, top, group_width, group_h), label, FONT_GROUP)

    top += group_h
    left = 0
    for key, label, width_col, align in COLUMNS:
        draw_cell(draw, left, top, width_col, header_h, "#d9ecf9", "#18344f")
        draw_wrapped_cell(
            draw,
            (left, top, width_col, header_h),
            label,
            FONT_HEADER,
            max_lines=2,
            padding=7,
            align="center",
        )
        left += width_col

    top += header_h
    for row_index, row in enumerate(rows):
        left = 0
        fill = "#ffffff" if row_index % 2 == 0 else "#fbfdff"
        display = row.get("display", {})
        for key, label, width_col, align in COLUMNS:
            draw_cell(draw, left, top, width_col, row_h, fill, "#334155")
            draw_wrapped_cell(
                draw,
                (left, top, width_col, row_h),
                str(display.get(key) or "-"),
                FONT_CELL,
                max_lines=2 if key == "lessonName" else 1,
                padding=8 if key == "lessonName" else 5,
                align=align,
            )
            left += width_col
        top += row_h

    name = safe_filename(entry.get("requestedName") or "student")
    path = image_dir / f"{entry['index']:02d}_{name}_反馈表格.png"
    image.save(path, "PNG")
    return path


def set_run_font(run, name: str = "Microsoft YaHei") -> None:
    run.font.name = name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), name)
    run._element.rPr.rFonts.set(qn("w:ascii"), name)
    run._element.rPr.rFonts.set(qn("w:hAnsi"), name)


def add_paragraph(doc: Document, text: str = "", size: int = 10.5, bold: bool = False):
    paragraph = doc.add_paragraph()
    run = paragraph.add_run(text)
    set_run_font(run)
    run.font.size = Pt(size)
    run.bold = bold
    return paragraph


def add_status_line(doc: Document, entry: dict) -> None:
    status = entry.get("status", "")
    note = entry.get("note", "")
    paragraph = doc.add_paragraph()
    label = paragraph.add_run(f"状态：{status}")
    set_run_font(label)
    label.font.size = Pt(10)
    if status == "暂缓发送":
        label.font.color.rgb = RGBColor(192, 76, 0)
    elif status in ("需核对身份", "未匹配到Excel学生"):
        label.font.color.rgb = RGBColor(180, 38, 38)
    else:
        label.font.color.rgb = RGBColor(15, 118, 110)
    if note:
        tail = paragraph.add_run(f"｜原备注：{note}")
        set_run_font(tail)
        tail.font.size = Pt(10)
        tail.font.color.rgb = RGBColor(82, 82, 82)


def build_docx(data: dict, image_paths: dict[int, Path], output_docx: Path) -> None:
    doc = Document()
    section = doc.sections[0]
    section.orientation = WD_ORIENT.LANDSCAPE
    section.page_width = Inches(11.69)
    section.page_height = Inches(8.27)
    section.top_margin = Inches(0.35)
    section.bottom_margin = Inches(0.35)
    section.left_margin = Inches(0.45)
    section.right_margin = Inches(0.45)

    style = doc.styles["Normal"]
    style.font.name = "Microsoft YaHei"
    style._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")
    style.font.size = Pt(10.5)

    title = doc.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_run = title.add_run("待转发学生学情反馈整理")
    set_run_font(title_run)
    title_run.bold = True
    title_run.font.size = Pt(20)

    sub = doc.add_paragraph()
    sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    sub_run = sub.add_run(
        f"数据源：{data.get('workbookFileName', '')}｜生成时间：{datetime.now().strftime('%Y-%m-%d %H:%M')}"
    )
    set_run_font(sub_run)
    sub_run.font.size = Pt(9.5)
    sub_run.font.color.rgb = RGBColor(88, 98, 112)

    add_paragraph(
        doc,
        "说明：每个学生按“姓名 + 图片 + 点评”排列；标记为“需核对身份/暂缓发送”的，请确认后再发。",
        size=10,
    )

    entries = data.get("entries", [])
    for idx, entry in enumerate(entries):
        doc.add_page_break()
        heading = doc.add_paragraph()
        run = heading.add_run(f"{entry['index']:02d}  {entry.get('requestedName', '')}")
        set_run_font(run)
        run.bold = True
        run.font.size = Pt(16)
        if entry.get("student"):
            meta = heading.add_run(
                f"（ID {entry['student'].get('id', '')}｜第{entry.get('selection', {}).get('start', '?')}—{entry.get('selection', {}).get('end', '?')}讲）"
            )
            set_run_font(meta)
            meta.font.size = Pt(10)
            meta.font.color.rgb = RGBColor(88, 98, 112)

        add_status_line(doc, entry)

        image_path = image_paths.get(entry["index"])
        if image_path:
            doc.add_picture(str(image_path), width=Inches(10.7))
        else:
            add_paragraph(doc, "图片：未生成（未匹配到Excel记录或当前范围无课程记录）", size=10)

        add_paragraph(doc, "点评：", size=11, bold=True)
        for line in (entry.get("feedback") or "").splitlines():
            if line.strip():
                add_paragraph(doc, line.strip(), size=10.5)
            else:
                doc.add_paragraph()

    output_docx.parent.mkdir(parents=True, exist_ok=True)
    doc.save(output_docx)


def build_html(data: dict, image_paths: dict[int, Path], output_html: Path) -> None:
    parts = [
        "<!doctype html><html><head><meta charset='utf-8'>",
        "<title>待转发学生学情反馈整理</title>",
        "<style>body{font-family:'Microsoft YaHei',sans-serif;background:#f7faf8;color:#14221e;margin:28px}"
        ".card{background:#fff;border:1px solid #cbd5cf;border-radius:14px;padding:18px;margin:20px 0;box-shadow:0 8px 24px rgba(15,118,110,.08)}"
        "h1{margin:0 0 6px} h2{margin:0 0 8px;color:#0f766e}.meta{color:#64748b;font-size:13px}.status{font-weight:700}.warn{color:#b91c1c}.hold{color:#c2410c}.ok{color:#0f766e}"
        "img{max-width:100%;border:1px dashed #9ab;display:block;margin:12px 0}.feedback{white-space:pre-wrap;line-height:1.7;font-size:15px}</style></head><body>",
        "<h1>待转发学生学情反馈整理</h1>",
        f"<p class='meta'>数据源：{html.escape(data.get('workbookFileName',''))}</p>",
    ]
    for entry in data.get("entries", []):
        status = entry.get("status", "")
        status_class = "hold" if status == "暂缓发送" else "warn" if status != "需发送" else "ok"
        parts.append("<section class='card'>")
        parts.append(f"<h2>{entry['index']:02d} {html.escape(entry.get('requestedName',''))}</h2>")
        parts.append(
            f"<div class='status {status_class}'>状态：{html.escape(status)}｜原备注：{html.escape(entry.get('note',''))}</div>"
        )
        image_path = image_paths.get(entry["index"])
        if image_path:
            rel = image_path.relative_to(output_html.parent).as_posix()
            parts.append(f"<img src='{html.escape(rel)}' alt='{html.escape(entry.get('requestedName',''))}反馈表格'>")
        else:
            parts.append("<p>图片：未生成（未匹配到Excel记录或当前范围无课程记录）</p>")
        parts.append("<div class='feedback'><strong>点评：</strong>\n")
        parts.append(html.escape(entry.get("feedback") or ""))
        parts.append("</div></section>")
    parts.append("</body></html>")
    output_html.write_text("".join(parts), encoding="utf-8")


def main() -> None:
    if len(sys.argv) < 3:
        raise SystemExit("Usage: build_forward_feedback_doc.py data.json output_dir")
    data_path = Path(sys.argv[1])
    output_dir = Path(sys.argv[2])
    image_dir = output_dir / "images"
    image_dir.mkdir(parents=True, exist_ok=True)

    data = json.loads(data_path.read_text(encoding="utf-8"))
    image_paths: dict[int, Path] = {}
    for entry in data.get("entries", []):
        image_path = render_table_image(entry, data.get("sourceTitle") or "学情阶段反馈", image_dir)
        if image_path:
            image_paths[int(entry["index"])] = image_path

    build_docx(data, image_paths, output_dir / "待转发学生学情反馈整理.docx")
    build_html(data, image_paths, output_dir / "待转发学生学情反馈整理.html")
    print(output_dir / "待转发学生学情反馈整理.docx")
    print(output_dir / "待转发学生学情反馈整理.html")


if __name__ == "__main__":
    main()
