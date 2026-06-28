"""RAG 管道：切片 → 向量化 → 检索 → LLM 生成"""
from app.rag.pipeline import RAGPipeline, get_rag_pipeline

__all__ = ["RAGPipeline", "get_rag_pipeline"]
