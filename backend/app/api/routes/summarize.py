"""独立路由：文件概括 + PPT 生成 + PPT 列表"""
import io
import json
import os as _os
import uuid as _uuid
from urllib.parse import quote
from fastapi import APIRouter, HTTPException, UploadFile, File, Form
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlmodel import col, func, select

from app.api.deps import CurrentUser, SessionDep
from app.models import PptRecord, PptRecordPublic, PptRecordsPublic

router = APIRouter(prefix="/summarize", tags=["summarize"])


class SummarizeResponse(BaseModel):
    summary: str
    key_topics: list[str]
    suggested_approach: str


@router.post("/", response_model=SummarizeResponse)
async def summarize_document(
    *, session: SessionDep, current_user: CurrentUser, file: UploadFile = File(...)
):
    content = await file.read()
    ext = (file.filename or "file").rsplit(".", 1)[-1] if file.filename else "txt"
    import tempfile, os
    with tempfile.NamedTemporaryFile(suffix=f".{ext}", delete=False) as tmp:
        tmp.write(content)
        tmp_path = tmp.name
    try:
        from app.file_parser import extract_text
        text = extract_text(tmp_path, ext if ext in ("pdf", "docx", "txt") else "txt")
    finally:
        os.unlink(tmp_path)
    if not text or len(text.strip()) < 10:
        raise HTTPException(400, "文件内容为空或无法解析")
    try:
        from app.core.llm import _call_deepseek
        prompt = "You are an education analyst. Analyze the document. Return JSON with: summary, key_topics, suggested_approach."
        result = _call_deepseek(prompt, text[:8000], temperature=0.3)
        cleaned = result.strip()
        if cleaned.startswith("```"):
            lines = cleaned.split("\n")
            cleaned = "\n".join(lines[1:-1]) if lines[-1].strip() == "```" else "\n".join(lines[1:])
        data = json.loads(cleaned)
        return SummarizeResponse(
            summary=data.get("summary", ""),
            key_topics=data.get("key_topics", []),
            suggested_approach=data.get("suggested_approach", ""),
        )
    except Exception:
        return SummarizeResponse(summary=text[:500], key_topics=[], suggested_approach="")


# ==================== PPT 生成 ====================


@router.post("/generate-ppt")
async def generate_ppt(
    *, session: SessionDep, current_user: CurrentUser, file: UploadFile = File(...),
    style: str = Form(default="professional"), slide_count: int = Form(default=8),
):
    """上传文件 → 千问 AI 生成 PPT 内容 → 生成 PPTX 文件"""
    content = await file.read()
    ext = (file.filename or "file").rsplit(".", 1)[-1] if file.filename else "txt"
    import tempfile, os
    with tempfile.NamedTemporaryFile(suffix=f".{ext}", delete=False) as tmp:
        tmp.write(content); tmp_path = tmp.name
    try:
        from app.file_parser import extract_text
        text = extract_text(tmp_path, ext if ext in ("pdf", "docx", "txt") else "txt")
    finally:
        os.unlink(tmp_path)
    if not text or len(text.strip()) < 10:
        raise HTTPException(400, "文件内容为空")

    # 千问 AI 生成 PPT 结构
    from app.core.llm import _call_llm
    prompt = (
        f"你是一个PPT设计专家。根据以下文档内容生成{slide_count}页PPT的完整内容。"
        f"风格：{style}。每页包含：标题和3-5个要点。"
        "以JSON数组返回，格式：[{\"title\":\"页标题\",\"bullets\":[\"要点1\",\"要点2\",\"要点3\"]}]"
    )
    result = _call_llm(prompt, text[:8000], temperature=0.5, max_tokens=3000)
    cleaned = result.strip()
    if cleaned.startswith("```"):
        lines = cleaned.split("\n")
        cleaned = "\n".join(lines[1:-1]) if lines[-1].strip() == "```" else "\n".join(lines[1:])
    slides_data = json.loads(cleaned)

    # 用 python-pptx 生成实际 PPTX
    from pptx import Presentation
    from pptx.util import Inches, Pt
    from pptx.dml.color import RGBColor

    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)

    # 封面
    cover = prs.slides.add_slide(prs.slide_layouts[6])  # blank
    cover.shapes.add_textbox(Inches(1), Inches(2.5), Inches(11), Inches(2)).text_frame.text = (
        file.filename or "Presentation"
    )
    cover.shapes[0].text_frame.paragraphs[0].font.size = Pt(44)
    cover.shapes[0].text_frame.paragraphs[0].font.bold = True
    cover.shapes[0].text_frame.paragraphs[0].font.color.rgb = RGBColor(0x1a, 0x56, 0xdb)

    # 内容页
    for slide_data in slides_data:
        slide = prs.slides.add_slide(prs.slide_layouts[6])
        # 标题
        title_box = slide.shapes.add_textbox(Inches(0.8), Inches(0.4), Inches(11.7), Inches(1))
        title_box.text_frame.text = slide_data.get("title", "")
        title_box.text_frame.paragraphs[0].font.size = Pt(32)
        title_box.text_frame.paragraphs[0].font.bold = True
        title_box.text_frame.paragraphs[0].font.color.rgb = RGBColor(0x1a, 0x56, 0xdb)
        # 分隔线
        slide.shapes.add_shape(1, Inches(0.8), Inches(1.3), Inches(11.7), Inches(0.03)).fill.solid()
        slide.shapes[-1].fill.fore_color.rgb = RGBColor(0x1a, 0x56, 0xdb)
        # 要点
        bullets_box = slide.shapes.add_textbox(Inches(1.2), Inches(1.6), Inches(10.9), Inches(5))
        tf = bullets_box.text_frame
        for i, bullet in enumerate(slide_data.get("bullets", [])):
            if i == 0:
                tf.paragraphs[0].text = f"• {bullet}"
                tf.paragraphs[0].font.size = Pt(20)
            else:
                p = tf.add_paragraph()
                p.text = f"• {bullet}"
                p.font.size = Pt(20)

    buffer = io.BytesIO()
    prs.save(buffer)
    buffer.seek(0)

    safe_name = (file.filename or "presentation").rsplit(".", 1)[0][:30]

    # 保存 PPT 记录
    ppt_path = f"uploads/ppt/{_uuid.uuid4()}.pptx"
    import os as _os
    _os.makedirs("uploads/ppt", exist_ok=True)
    with open(ppt_path, "wb") as f:
        buffer.seek(0)
        f.write(buffer.read())
        buffer.seek(0)

    record = PptRecord(
        title=safe_name,
        original_filename=file.filename or "presentation",
        file_path=ppt_path,
        file_size=len(buffer.getvalue()),
        slide_count=len(slides_data),
        extracted_text=text[:5000] if text else "",
        slides_json=json.dumps(slides_data, ensure_ascii=False),
        style=style,
        owner_id=current_user.id,
    )
    session.add(record)
    session.commit()

    return StreamingResponse(
        buffer,
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(safe_name)}.pptx"},
    )


# ==================== PPT 列表 & 导出 ====================


@router.get("/ppt-list", response_model=PptRecordsPublic)
def list_ppts(session: SessionDep, current_user: CurrentUser, skip: int = 0, limit: int = 100):
    if current_user.is_superuser:
        cs = select(func.count()).select_from(PptRecord)
        st = select(PptRecord)
    else:
        cs = select(func.count()).select_from(PptRecord).where(PptRecord.owner_id == current_user.id)
        st = select(PptRecord).where(PptRecord.owner_id == current_user.id)
    count = session.exec(cs).one()
    st = st.order_by(col(PptRecord.created_at).desc()).offset(skip).limit(limit)
    records = session.exec(st).all()
    return PptRecordsPublic(
        data=[PptRecordPublic.model_validate(r) for r in records],
        count=count,
    )


class SavePptRequest(BaseModel):
    slides: list[dict]
    style: str = "professional"


@router.put("/ppt/{ppt_id}/save")
def save_ppt(ppt_id: str, *, session: SessionDep, current_user: CurrentUser, body: SavePptRequest):
    """保存编辑后的PPT幻灯片并重新生成PPTX"""
    try: uid = _uuid.UUID(ppt_id)
    except ValueError: raise HTTPException(400, "无效ID")
    rec = session.get(PptRecord, uid)
    if not rec: raise HTTPException(404, "PPT不存在")
    if not current_user.is_superuser and rec.owner_id != current_user.id:
        raise HTTPException(403, "无权访问")

    import json as _json
    rec.slides_json = _json.dumps(body.slides, ensure_ascii=False)
    rec.style = body.style
    rec.slide_count = len(body.slides)
    session.add(rec); session.commit()

    # Regenerate PPTX
    from pptx import Presentation
    from pptx.util import Inches, Pt
    from pptx.dml.color import RGBColor

    prs = Presentation()
    prs.slide_width = Inches(13.333); prs.slide_height = Inches(7.5)

    cover = prs.slides.add_slide(prs.slide_layouts[6])
    cover.shapes.add_textbox(Inches(1), Inches(2.5), Inches(11), Inches(2)).text_frame.text = rec.title
    cover.shapes[0].text_frame.paragraphs[0].font.size = Pt(44)
    cover.shapes[0].text_frame.paragraphs[0].font.bold = True
    cover.shapes[0].text_frame.paragraphs[0].font.color.rgb = RGBColor(0xe8, 0x91, 0xb0)

    for sd in body.slides:
        slide = prs.slides.add_slide(prs.slide_layouts[6])
        tb = slide.shapes.add_textbox(Inches(0.8), Inches(0.4), Inches(11.7), Inches(1))
        tb.text_frame.text = sd.get("title", ""); tb.text_frame.paragraphs[0].font.size = Pt(32)
        tb.text_frame.paragraphs[0].font.bold = True
        tb.text_frame.paragraphs[0].font.color.rgb = RGBColor(0xe8, 0x91, 0xb0)
        slide.shapes.add_shape(1, Inches(0.8), Inches(1.3), Inches(11.7), Inches(0.03)).fill.solid()
        slide.shapes[-1].fill.fore_color.rgb = RGBColor(0xe8, 0x91, 0xb0)
        bb = slide.shapes.add_textbox(Inches(1.2), Inches(1.6), Inches(10.9), Inches(5))
        tf = bb.text_frame
        for i, bullet in enumerate(sd.get("bullets", [])):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            p.text = f"• {bullet}"; p.font.size = Pt(20)

    buf = io.BytesIO(); prs.save(buf); buf.seek(0)
    with open(rec.file_path, "wb") as f: f.write(buf.read()); buf.seek(0)

    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(rec.title)}.pptx"})


@router.get("/ppt/{ppt_id}/export")
def export_ppt(ppt_id: str, session: SessionDep, current_user: CurrentUser):
    try:
        uid = _uuid.UUID(ppt_id)
    except ValueError:
        raise HTTPException(400, "无效ID")
    rec = session.get(PptRecord, uid)
    if not rec: raise HTTPException(404, "PPT不存在")
    if not current_user.is_superuser and rec.owner_id != current_user.id:
        raise HTTPException(403, "无权访问")
    if not _os.path.exists(rec.file_path):
        raise HTTPException(404, "文件已删除")
    with open(rec.file_path, "rb") as f:
        data = f.read()
    return StreamingResponse(
        io.BytesIO(data),
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(rec.title)}.pptx"},
    )
