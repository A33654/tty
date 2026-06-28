"""RAG 聊天 API —— 向量检索 + LLM 生成 + 幻觉控制"""
from fastapi import APIRouter
from pydantic import BaseModel

from app.api.deps import CurrentUser, SessionDep
from app.rag import get_rag_pipeline

router = APIRouter(prefix="/chat", tags=["chat"])


class ChatRequest(BaseModel):
    message: str


class ChatResponse(BaseModel):
    reply: str
    sources: list[dict]
    confidence: float


@router.post("/", response_model=ChatResponse)
def chat(*, session: SessionDep, current_user: CurrentUser, body: ChatRequest):
    """RAG 聊天：向量检索 → LLM 生成 → 幻觉控制"""
    msg = body.message.strip()
    if not msg:
        return ChatResponse(reply="请输入问题", sources=[], confidence=0.0)

    pipeline = get_rag_pipeline()

    # 1. 检索
    retrieved = pipeline.retrieve(msg, top_k=5)

    # 2. 生成
    result = pipeline.generate(msg, retrieved)

    return ChatResponse(
        reply=result["answer"],
        sources=result.get("sources", []),
        confidence=result.get("confidence", 0.0),
    )
