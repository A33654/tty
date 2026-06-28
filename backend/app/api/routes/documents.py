import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, UploadFile, File
from pydantic import BaseModel
from sqlmodel import col, func, select

from app.api.deps import CurrentUser, SessionDep
from app.core.config import settings
from app.core.neo4j import (
    create_relation_in_neo4j,
    get_neo4j_driver,
    sync_knowledge_point_to_neo4j,
)
from app.file_parser import extract_text
from app.knowledge_extractor import analyze_document
from app.models import (
    Document,
    DocumentPublic,
    DocumentsPublic,
    DocumentStatus,
    KnowledgePoint,
    KnowledgePointCreate,
    KnowledgePointPublic,
    KnowledgeRelation,
)
from app.rag_engine import (
    analyze_with_rag,
    get_kp_index,
    RAGResult,
)

router = APIRouter(prefix="/documents", tags=["documents"])

UPLOAD_DIR = Path("uploads")
UPLOAD_DIR.mkdir(exist_ok=True)

ALLOWED_TYPES = {
    "text/plain": "txt",
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
}


class RAGAnalysisResponse(BaseModel):
    document: DocumentPublic
    rag_result: dict


def _document_to_public(doc: Document) -> DocumentPublic:
    return DocumentPublic(
        id=doc.id,
        filename=doc.filename,
        original_filename=doc.original_filename,
        file_type=doc.file_type,
        file_size=doc.file_size,
        status=doc.status,
        error_message=doc.error_message,
        created_at=doc.created_at,
        owner_id=doc.owner_id,
        extracted_text=doc.extracted_text[:500] if doc.extracted_text else None,
        knowledge_points=[
            KnowledgePointPublic.model_validate(kp)
            for kp in doc.knowledge_points
        ],
    )


# ==================== 文档 CRUD ====================


@router.get("/", response_model=DocumentsPublic)
def read_documents(
    session: SessionDep,
    current_user: CurrentUser,
    skip: int = 0,
    limit: int = 100,
) -> Any:
    """获取文档列表"""
    if current_user.is_superuser:
        count_statement = select(func.count()).select_from(Document)
        statement = select(Document)
    else:
        count_statement = (
            select(func.count())
            .select_from(Document)
            .where(Document.owner_id == current_user.id)
        )
        statement = select(Document).where(Document.owner_id == current_user.id)

    count = session.exec(count_statement).one()
    statement = (
        statement.order_by(col(Document.created_at).desc())
        .offset(skip)
        .limit(limit)
    )
    docs = session.exec(statement).all()
    return DocumentsPublic(
        data=[_document_to_public(d) for d in docs],
        count=count,
    )


@router.get("/{id}", response_model=DocumentPublic)
def read_document(
    id: uuid.UUID, session: SessionDep, current_user: CurrentUser
) -> Any:
    """获取文档详情"""
    doc = session.get(Document, id)
    if not doc:
        raise HTTPException(status_code=404, detail="文档不存在")
    if not current_user.is_superuser and doc.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="无权访问")
    return _document_to_public(doc)


@router.delete("/{id}")
def delete_document(
    id: uuid.UUID, session: SessionDep, current_user: CurrentUser
) -> dict:
    """删除文档及其文件"""
    doc = session.get(Document, id)
    if not doc:
        raise HTTPException(status_code=404, detail="文档不存在")
    if not current_user.is_superuser and doc.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="无权删除")

    file_path = Path(doc.file_path)
    if file_path.exists():
        file_path.unlink()

    session.delete(doc)
    session.commit()
    return {"message": "文档已删除"}


# ==================== 文件上传 ====================


@router.post("/upload", response_model=DocumentPublic)
async def upload_document(
    *,
    session: SessionDep,
    current_user: CurrentUser,
    file: UploadFile = File(...),
) -> Any:
    """上传文档文件（TXT/PDF/DOCX），自动解析文本"""
    # 兼容前端 MIME 类型
    content_type = file.content_type or ""
    if "pdf" in content_type or file.filename and file.filename.endswith(".pdf"):
        content_type = "application/pdf"
    elif "docx" in content_type or "word" in content_type or (file.filename and file.filename.endswith(".docx")):
        content_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    elif "text" in content_type or (file.filename and file.filename.endswith(".txt")):
        content_type = "text/plain"

    if content_type not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"不支持的文件类型。支持: PDF, DOCX, TXT",
        )

    file_type = ALLOWED_TYPES[content_type]

    # 保存文件
    doc_id = uuid.uuid4()
    ext = (file.filename or "file").rsplit(".", 1)[-1] if file.filename and "." in (file.filename or "") else file_type
    if ext not in ("pdf", "docx", "txt"):
        ext = file_type
    saved_filename = f"{doc_id}.{ext}"
    file_path = UPLOAD_DIR / saved_filename

    content = await file.read()
    with open(file_path, "wb") as buffer:
        buffer.write(content)

    file_size = len(content)

    # 创建数据库记录
    doc = Document(
        id=doc_id,
        filename=saved_filename,
        original_filename=file.filename or "unknown",
        file_type=file_type,
        file_size=file_size,
        file_path=str(file_path.absolute()),
        status=DocumentStatus.UPLOADED,
        owner_id=current_user.id,
    )

    # 立即解析文本
    try:
        text = extract_text(str(file_path.absolute()), file_type)
        doc.extracted_text = text
        doc.status = DocumentStatus.ANALYZING
    except Exception as e:
        doc.status = DocumentStatus.FAILED
        doc.error_message = f"文本解析失败: {str(e)}"
        session.add(doc)
        session.commit()
        session.refresh(doc)
        return _document_to_public(doc)

    session.add(doc)
    session.commit()
    session.refresh(doc)

    # 自动触发 RAG 分析（上传即解析）
    try:
        _run_rag_analysis(doc, text, current_user.id, session)
    except Exception:
        doc.status = DocumentStatus.FAILED
        doc.error_message = "自动分析失败"
        session.add(doc)
        session.commit()

    session.refresh(doc)
    return _document_to_public(doc)


def _run_rag_analysis(doc: Document, text: str, owner_id: uuid.UUID, session) -> None:
    """执行 RAG 分析：LLM提取 → 匹配 → 创建 → 同步"""
    doc.status = DocumentStatus.ANALYZING
    session.add(doc)
    session.commit()

    # 1. 提取
    try:
        from app.core.llm import extract_knowledge_with_llm
        llm_result = extract_knowledge_with_llm(text)
        subject = llm_result.get("subject", "通用")
        llm_kps = llm_result.get("knowledge_points", [])
        llm_relations = llm_result.get("relations", [])
    except Exception:
        from app.knowledge_extractor import analyze_document
        fallback = analyze_document(text)
        subject = fallback["subject"]
        llm_kps = fallback["knowledge_points"]
        llm_relations = fallback["relations"]

    # 2. 创建知识点
    for kp_data in llm_kps:
        if kp_data.get("confidence", 0.7) < 0.5:
            continue
        try:
            existing = session.exec(
                select(KnowledgePoint).where(
                    KnowledgePoint.name == kp_data["name"],
                    KnowledgePoint.owner_id == owner_id,
                )
            ).first()
            if existing:
                if existing not in doc.knowledge_points:
                    doc.knowledge_points.append(existing)
                continue

            kp_create = KnowledgePointCreate(
                name=kp_data["name"],
                subject=kp_data.get("subject", subject),
                description=kp_data.get("description", "")[:2000],
            )
            kp = KnowledgePoint.model_validate(kp_create, update={"owner_id": owner_id})
            session.add(kp)
            session.commit()
            session.refresh(kp)
            doc.knowledge_points.append(kp)
        except Exception:
            continue

    # 3. 创建关系
    name_to_id: dict[str, uuid.UUID] = {}
    for kp in doc.knowledge_points:
        name_to_id[kp.name] = kp.id
    for rel in llm_relations:
        src = name_to_id.get(rel.get("source_name", ""))
        tgt = name_to_id.get(rel.get("target_name", ""))
        if not src or not tgt:
            continue
        rel_type = rel.get("relation_type", "related_to")
        if rel_type not in ("prerequisite", "contains", "related_to"):
            rel_type = "related_to"
        try:
            exist = session.exec(
                select(KnowledgeRelation).where(
                    KnowledgeRelation.source_id == src,
                    KnowledgeRelation.target_id == tgt,
                )
            ).first()
            if not exist:
                session.add(KnowledgeRelation(source_id=src, target_id=tgt, relation_type=rel_type))
        except Exception:
            continue

    doc.status = DocumentStatus.COMPLETED
    session.add(doc)
    session.commit()


# ==================== RAG 分析 ====================


@router.post("/{id}/analyze", response_model=dict)
def analyze_with_rag_endpoint(
    id: uuid.UUID,
    session: SessionDep,
    current_user: CurrentUser,
) -> Any:
    """
    RAG 分析：分块 → 提取 → 匹配已有知识点 → 建议关联 → 自动创建
    """
    doc = session.get(Document, id)
    if not doc:
        raise HTTPException(status_code=404, detail="文档不存在")
    if not current_user.is_superuser and doc.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="无权访问")
    if not doc.extracted_text:
        raise HTTPException(status_code=400, detail="文档尚未解析")

    doc.status = DocumentStatus.ANALYZING
    session.add(doc)
    session.commit()

    try:
        # 1. 优先使用 LLM 提取知识点
        try:
            from app.core.llm import extract_knowledge_with_llm
            llm_result = extract_knowledge_with_llm(doc.extracted_text)
            subject = llm_result.get("subject", "通用")
            llm_kps = llm_result.get("knowledge_points", [])
            llm_relations = llm_result.get("relations", [])
        except Exception as llm_err:
            # LLM 不可用时回退到正则提取
            from app.knowledge_extractor import analyze_document
            fallback = analyze_document(doc.extracted_text)
            subject = fallback["subject"]
            llm_kps = fallback["knowledge_points"]
            llm_relations = fallback["relations"]

        # 2. RAG 匹配已有知识点
        kp_index = get_kp_index()
        rag_result = analyze_with_rag(doc.extracted_text, kp_index)

        # 2. 处理匹配结果 — 关联已有知识点到文档
        matched_kp_ids = set()
        for match in rag_result.matched_kps:
            try:
                kp_id = uuid.UUID(match["kp_id"])
                matched_kp_ids.add(kp_id)
                kp = session.get(KnowledgePoint, kp_id)
                if kp and kp not in doc.knowledge_points:
                    doc.knowledge_points.append(kp)
            except ValueError:
                pass

        # 3. 处理 LLM 提取的知识点 — 自动创建
        created_kps = []
        for kp_data in llm_kps:
            confidence = kp_data.get("confidence", 0.7)
            if confidence < 0.5:
                continue
            # 去重检查
            existing = session.exec(
                select(KnowledgePoint).where(
                    KnowledgePoint.name == kp_data["name"],
                    KnowledgePoint.owner_id == current_user.id,
                )
            ).first()
            if existing:
                if existing.id not in matched_kp_ids:
                    doc.knowledge_points.append(existing)
                continue

            kp_create = KnowledgePointCreate(
                name=kp_data["name"],
                subject=kp_data.get("subject", subject),
                description=kp_data.get("description", "")[:2000],
            )
            kp = KnowledgePoint.model_validate(
                kp_create, update={"owner_id": current_user.id}
            )
            session.add(kp)
            session.commit()
            session.refresh(kp)
            created_kps.append(kp)
            doc.knowledge_points.append(kp)

            # 同步到 Neo4j + 索引
            try:
                driver = get_neo4j_driver()
                sync_knowledge_point_to_neo4j(
                    driver, str(kp.id), kp.name, kp.subject, kp.description or ""
                )
            except Exception:
                pass
            kp_index.add(str(kp.id), kp.name, kp.subject, kp.description or "")

        # 4. 处理 LLM 提取的关系 + RAG 建议的关系
        created_relations = []
        # 用名称映射到 ID
        name_to_id: dict[str, uuid.UUID] = {}
        for kp in created_kps:
            name_to_id[kp.name] = kp.id
        # 也加入已匹配的
        for m in rag_result.matched_kps:
            try:
                name_to_id[m["name"]] = uuid.UUID(m["kp_id"])
            except ValueError:
                pass

        # 处理 LLM 关系
        for rel in llm_relations:
            src_name = rel.get("source_name", "")
            tgt_name = rel.get("target_name", "")
            src_id = name_to_id.get(src_name)
            tgt_id = name_to_id.get(tgt_name)
            if not src_id or not tgt_id:
                continue
            rel_type = rel.get("relation_type", "related_to")
            if rel_type not in ("prerequisite", "contains", "related_to"):
                rel_type = "related_to"
            try:
                existing_rel = session.exec(
                    select(KnowledgeRelation).where(
                        KnowledgeRelation.source_id == src_id,
                        KnowledgeRelation.target_id == tgt_id,
                    )
                ).first()
                if not existing_rel:
                    relation = KnowledgeRelation(
                        source_id=src_id,
                        target_id=tgt_id,
                        relation_type=rel_type,
                    )
                    session.add(relation)
                    created_relations.append(rel)
                    try:
                        driver = get_neo4j_driver()
                        create_relation_in_neo4j(
                            driver, str(src_id), str(tgt_id), rel_type
                        )
                    except Exception:
                        pass
            except ValueError:
                pass

        # 也处理 RAG 建议的关系
        for rel in rag_result.suggested_relations:
            try:
                src_id = uuid.UUID(rel["source_kp_id"])
                tgt_id = uuid.UUID(rel["target_kp_id"])
                existing_rel = session.exec(
                    select(KnowledgeRelation).where(
                        KnowledgeRelation.source_id == src_id,
                        KnowledgeRelation.target_id == tgt_id,
                    )
                ).first()
                if not existing_rel:
                    relation = KnowledgeRelation(
                        source_id=src_id,
                        target_id=tgt_id,
                        relation_type="related_to",
                    )
                    session.add(relation)
                    created_relations.append(rel)

                    try:
                        driver = get_neo4j_driver()
                        create_relation_in_neo4j(
                            driver, str(src_id), str(tgt_id), "related_to"
                        )
                    except Exception:
                        pass
            except ValueError:
                pass

        doc.status = DocumentStatus.COMPLETED
        session.add(doc)
        session.commit()
        session.refresh(doc)

        return {
            "document": _document_to_public(doc).model_dump(),
            "rag_result": {
                "chunks_count": len(rag_result.chunks),
                "chunks": [
                    {"title": c["title"], "content_preview": c["content"][:200]}
                    for c in rag_result.chunks
                ],
                "extracted_count": len(rag_result.extracted_kps),
                "matched_existing_kps": [
                    {"name": m["name"], "score": m["score"], "chunk": m.get("chunk_title", "")}
                    for m in rag_result.matched_kps
                ],
                "created_new_kps": [kp.name for kp in created_kps],
                "created_relations": len(created_relations),
                "new_kp_suggestions": [
                    {"name": s["name"], "confidence": s["confidence"]}
                    for s in rag_result.new_kp_suggestions[:10]
                ],
            },
        }

    except Exception as e:
        doc.status = DocumentStatus.FAILED
        doc.error_message = str(e)
        session.add(doc)
        session.commit()
        raise HTTPException(status_code=500, detail=f"分析失败: {str(e)}")


# ==================== 知识搜索（RAG 检索） ====================


class SearchRequest(BaseModel):
    query: str
    top_k: int = 5


@router.post("/search")
def search_knowledge(
    body: SearchRequest,
    session: SessionDep,
    current_user: CurrentUser,
) -> Any:
    """用自然语言搜索相关知识图谱节点"""
    kp_index = get_kp_index()
    results = kp_index.search(body.query, top_k=body.top_k)

    # 补充详细信息
    enriched = []
    for r in results:
        try:
            kp = session.get(KnowledgePoint, uuid.UUID(r["kp_id"]))
            if kp and (current_user.is_superuser or kp.owner_id == current_user.id):
                enriched.append({
                    **r,
                    "owner_id": str(kp.owner_id),
                    "created_at": str(kp.created_at) if kp.created_at else None,
                })
        except Exception:
            pass

    return {"query": body.query, "results": enriched}
