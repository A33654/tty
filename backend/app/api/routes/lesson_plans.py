import io
import json
import uuid
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Query, UploadFile, File
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlmodel import col, func, select

from app.api.deps import CurrentUser, SessionDep
from app.models import (
    KnowledgePoint, KnowledgePointPublic,
    LessonPlan, LessonPlanCreate, LessonPlanPublic, LessonPlansPublic, LessonPlanUpdate,
)

router = APIRouter(prefix="/lesson-plans", tags=["lesson-plans"])

# MODELS
class AILessonPlanRequest(BaseModel):
    knowledge_point_ids: list[str] = []
    subject: str = ""
    grade_level: str = ""
    extra_context: str = ""
    style: str = ""
    requirements: str = ""
    summary_text: str = ""

class SummarizeResponse(BaseModel):
    summary: str
    key_topics: list[str]
    suggested_approach: str

class GenerateResponse(BaseModel):
    id: str
    title: str
    subject: str
    grade_level: str
    teaching_objectives: str
    teaching_process: str
    raw_text: str

# HELPERS
def _lp_to_public(lp):
    return LessonPlanPublic(
        id=lp.id, title=lp.title, subject=lp.subject,
        grade_level=lp.grade_level,
        teaching_objectives=lp.teaching_objectives,
        teaching_process=lp.teaching_process,
        owner_id=lp.owner_id, created_at=lp.created_at,
        knowledge_points=[KnowledgePointPublic.model_validate(kp) for kp in lp.knowledge_points],
    )

def _s(v):
    if isinstance(v, str): return v
    if isinstance(v, (dict, list)): return json.dumps(v, ensure_ascii=False, indent=2)
    return str(v) if v else ""

# CRUD
@router.get("/", response_model=LessonPlansPublic)
def read_lesson_plans(session: SessionDep, current_user: CurrentUser, skip: int = 0, limit: int = 100):
    if current_user.is_superuser:
        cs = select(func.count()).select_from(LessonPlan)
        st = select(LessonPlan)
    else:
        cs = select(func.count()).select_from(LessonPlan).where(LessonPlan.owner_id == current_user.id)
        st = select(LessonPlan).where(LessonPlan.owner_id == current_user.id)
    count = session.exec(cs).one()
    st = st.order_by(col(LessonPlan.created_at).desc()).offset(skip).limit(limit)
    return LessonPlansPublic(data=[_lp_to_public(lp) for lp in session.exec(st).all()], count=count)

@router.post("/summarize", response_model=SummarizeResponse)
async def summarize_document(*, session: SessionDep, current_user: CurrentUser, file: UploadFile = File(...)):
    content = await file.read()
    import tempfile, os as _os
    ext = (file.filename or "file").rsplit(".", 1)[-1] if file.filename else "txt"
    with tempfile.NamedTemporaryFile(suffix=f".{ext}", delete=False) as tmp:
        tmp.write(content)
        tmp_path = tmp.name
    try:
        from app.file_parser import extract_text
        text = extract_text(tmp_path, ext if ext in ("pdf","docx","txt") else "txt")
    finally:
        _os.unlink(tmp_path)
    if not text or len(text.strip()) < 10:
        raise HTTPException(400, "empty file")
    try:
        from app.core.llm import _call_deepseek
        prompt = "You are an education analyst. Analyze the document and return JSON with fields: summary, key_topics, suggested_approach."
        result = _call_deepseek(prompt, text[:8000], temperature=0.3)
        cleaned = result.strip()
        if cleaned.startswith("```"):
            parts = cleaned.split("\n")
            cleaned = "\n".join(parts[1:-1]) if parts[-1].strip() == "```" else "\n".join(parts[1:])
        data = json.loads(cleaned)
        return SummarizeResponse(
            summary=data.get("summary", ""),
            key_topics=data.get("key_topics", []),
            suggested_approach=data.get("suggested_approach", ""),
        )
    except Exception:
        return SummarizeResponse(summary=text[:500], key_topics=[], suggested_approach="")


# ==================== AI GENERATE ====================

@router.post("/ai-generate", response_model=GenerateResponse)
def ai_generate_lesson_plan(*, session: SessionDep, current_user: CurrentUser, body: AILessonPlanRequest):
    ctx_parts = []
    if body.summary_text:
        ctx_parts.append(f"Summary: {body.summary_text}")
    if body.requirements:
        ctx_parts.append(f"Requirements: {body.requirements}")
    if body.style:
        ctx_parts.append(f"Style: {body.style}")
    context = " | ".join(ctx_parts)

    from app.core.llm import _call_deepseek
    prompt = (
        "You are a teacher. Generate a complete lesson plan in JSON. "
        f"Subject: {body.subject or 'General'}. Grade: {body.grade_level or 'Middle'}. "
        f"Style: {body.style or 'Standard'}. {context}. "
        "Return JSON: {title, subject, grade_level, teaching_objectives, teaching_process}"
    )
    result = _call_deepseek(prompt, "Generate lesson plan", temperature=0.7, max_tokens=4000)
    cleaned = result.strip()
    if cleaned.startswith("```"):
        parts = cleaned.split("\n")
        cleaned = "\n".join(parts[1:-1]) if parts[-1].strip() == "```" else "\n".join(parts[1:])
    ai = json.loads(cleaned)

    raw_grade = _s(ai.get("grade_level", body.grade_level or ""))
    clean_grade = None
    for g in ["小学", "初中", "高中"]:
        if g in raw_grade:
            clean_grade = g
            break

    raw_text = (
        "# " + _s(ai.get("title", "Lesson Plan")) + "\n\n"
        "**Subject**: " + _s(ai.get("subject", body.subject)) + "\n"
        "**Grade**: " + raw_grade + "\n\n"
        "## Objectives\n" + _s(ai.get("teaching_objectives", "")) + "\n\n"
        "## Teaching Process\n" + _s(ai.get("teaching_process", ""))
    )

    lp = LessonPlan(
        title=_s(ai.get("title", f"{body.subject or 'General'} Plan")),
        subject=_s(ai.get("subject", body.subject or "General")),
        grade_level=clean_grade,
        teaching_objectives=_s(ai.get("teaching_objectives", "")),
        teaching_process=_s(ai.get("teaching_process", "")),
        owner_id=current_user.id,
    )
    session.add(lp); session.commit(); session.refresh(lp)

    return GenerateResponse(
        id=str(lp.id),
        title=_s(ai.get("title", "")),
        subject=_s(ai.get("subject", body.subject or "")),
        grade_level=raw_grade,
        teaching_objectives=_s(ai.get("teaching_objectives", "")),
        teaching_process=_s(ai.get("teaching_process", "")),
        raw_text=raw_text,
    )


# ==================== EXPORT ====================

@router.get("/{id}", response_model=LessonPlanPublic)
def read_lesson_plan(id: uuid.UUID, session: SessionDep, current_user: CurrentUser):
    lp = session.get(LessonPlan, id)
    if not lp: raise HTTPException(404, "not found")
    if not current_user.is_superuser and lp.owner_id != current_user.id: raise HTTPException(403, "forbidden")
    return _lp_to_public(lp)

@router.post("/", response_model=LessonPlanPublic)
def create_lesson_plan(*, session: SessionDep, current_user: CurrentUser, lp_in: LessonPlanCreate):
    kp_ids = lp_in.knowledge_point_ids
    lp_data = lp_in.model_dump(exclude={"knowledge_point_ids"})
    lp = LessonPlan.model_validate(lp_data, update={"owner_id": current_user.id})
    if kp_ids:
        for kid in kp_ids:
            kp = session.get(KnowledgePoint, kid)
            if kp: lp.knowledge_points.append(kp)
    session.add(lp); session.commit(); session.refresh(lp)
    return _lp_to_public(lp)

@router.put("/{id}", response_model=LessonPlanPublic)
def update_lesson_plan(*, session: SessionDep, current_user: CurrentUser, id: uuid.UUID, lp_in: LessonPlanUpdate):
    lp = session.get(LessonPlan, id)
    if not lp: raise HTTPException(404, "not found")
    if not current_user.is_superuser and lp.owner_id != current_user.id: raise HTTPException(403, "forbidden")
    d = lp_in.model_dump(exclude_unset=True)
    kp_ids = d.pop("knowledge_point_ids", None)
    lp.sqlmodel_update(d)
    if kp_ids is not None:
        lp.knowledge_points.clear()
        for kid in kp_ids:
            kp = session.get(KnowledgePoint, kid)
            if kp: lp.knowledge_points.append(kp)
    session.add(lp); session.commit(); session.refresh(lp)
    return _lp_to_public(lp)

@router.delete("/{id}")
def delete_lesson_plan(id: uuid.UUID, session: SessionDep, current_user: CurrentUser):
    lp = session.get(LessonPlan, id)
    if not lp: raise HTTPException(404, "not found")
    if not current_user.is_superuser and lp.owner_id != current_user.id: raise HTTPException(403, "forbidden")
    session.delete(lp); session.commit()
    return {"message": "deleted"}



# ==================== SUMMARIZE ====================

@router.get("/{id}/export")
def export_lesson_plan(id: uuid.UUID, session: SessionDep, current_user: CurrentUser):
    lp = session.get(LessonPlan, id)
    if not lp:
        raise HTTPException(404, "not found")
    if not current_user.is_superuser and lp.owner_id != current_user.id:
        raise HTTPException(403, "forbidden")
    from app.core.lesson_export import export_lesson_plan_to_docx
    lp_data = _lp_to_public(lp).model_dump()
    docx_bytes = export_lesson_plan_to_docx(lp_data)
    safe_name = lp.title.replace(" ", "_").replace("/", "_")[:50]
    return StreamingResponse(
        io.BytesIO(docx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(safe_name)}.docx"},
    )
