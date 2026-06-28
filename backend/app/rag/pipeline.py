"""RAG 完整管道：切片 → 向量化 → 检索 → LLM 生成 → 幻觉控制"""
import json
import uuid

from app.rag.embedder import embed_texts
from app.rag.vector_store import get_vector_store, VectorStore
from app.file_parser import extract_text


def chunk_text_semantic(text: str, max_chunk: int = 800, overlap: int = 100) -> list[dict]:
    """语义切片：按段落 + 滑动窗口重叠"""
    # 先按段落分
    paragraphs = [p.strip() for p in text.replace("\r\n", "\n").split("\n\n") if p.strip()]
    chunks = []

    for para in paragraphs:
        if len(para) <= max_chunk:
            chunks.append(para)
        else:
            # 长段落按句子分
            sentences = para.replace("。", "。\n").replace("！", "！\n").replace("？", "？\n").split("\n")
            current = ""
            for sent in sentences:
                sent = sent.strip()
                if not sent:
                    continue
                if len(current) + len(sent) > max_chunk and current:
                    chunks.append(current)
                    # 重叠：保留最后 overlap 字符
                    current = current[-overlap:] if len(current) > overlap else current
                current = current + sent
            if current.strip():
                chunks.append(current.strip())

    return [{"text": c, "chunk_idx": i} for i, c in enumerate(chunks) if len(c) > 20]


class RAGPipeline:
    def __init__(self):
        self.store = get_vector_store()
        self.store.load()

    def index_document(self, file_path: str, doc_id: str = "") -> int:
        """索引文档：切片 → 向量化 → 存储"""
        text = extract_text(file_path, file_path.rsplit(".", 1)[-1] if "." in file_path else "txt")
        if not text or len(text.strip()) < 10:
            return 0

        chunks_data = chunk_text_semantic(text)
        if not chunks_data:
            return 0

        texts = [c["text"] for c in chunks_data]
        vectors = embed_texts(texts)

        # 附加元数据
        for c in chunks_data:
            c["doc_id"] = doc_id or str(uuid.uuid4())
            c["source"] = file_path

        self.store.add(chunks_data, vectors)
        return len(chunks_data)

    def retrieve(self, query: str, top_k: int = 5) -> list[dict]:
        """检索：查询向量化 → 语义搜索"""
        query_vecs = embed_texts([query])
        if not query_vecs or query_vecs[0] is None:
            return []
        return self.store.search(query_vecs[0], top_k)

    def generate(
        self,
        query: str,
        retrieved: list[dict],
        temperature: float = 0.5,
    ) -> dict:
        """LLM 生成答案 + 幻觉控制"""
        if not retrieved:
            return {
                "answer": "抱歉，当前知识库中没有找到与您问题相关的内容。请先上传相关文档。",
                "sources": [],
                "confidence": 0.0,
            }

        # 构建上下文（带来源标记）
        context_parts = []
        sources = []
        seen = set()
        for i, chunk in enumerate(retrieved):
            src = chunk.get("source", "unknown")
            text = chunk.get("text", "")[:500]
            score = chunk.get("score", 0)
            context_parts.append(f"[来源{i+1} | 相关度:{score:.2f}] {text}")
            if src not in seen:
                sources.append({"source": src, "score": round(score, 3), "snippet": text[:150]})
                seen.add(src)

        context = "\n\n---\n\n".join(context_parts)

        # 调用千问生成
        try:
            from app.core.llm import _call_llm

            system = (
                "你是一个严谨的教学助手。严格遵守以下规则：\n"
                "1. 只基于提供的【知识库内容】回答问题\n"
                "2. 如果知识库没有相关信息，明确说「当前知识库未包含此信息」\n"
                "3. 引用时标注来源编号，如 [来源1]\n"
                "4. 不要编造知识库中没有的内容\n"
                "5. 回答简洁、准确、有教育意义"
            )
            user = f"知识库内容：\n{context}\n\n用户问题：{query}\n\n请基于以上知识库回答，标注来源。"
            answer = _call_llm(system, user, temperature=temperature, max_tokens=1500)
        except Exception:
            # LLM 不可用时，直接返回检索结果
            answer = "（AI 服务暂不可用，以下为检索到的相关内容）\n\n"
            for i, chunk in enumerate(retrieved[:3]):
                answer += f"[来源{i+1}] {chunk.get('text', '')[:300]}\n\n"

        # 计算综合置信度
        if retrieved:
            top_score = retrieved[0].get("score", 0)
            avg_score = sum(r.get("score", 0) for r in retrieved[:3]) / min(3, len(retrieved))
            confidence = round((top_score * 0.6 + avg_score * 0.4), 3)
        else:
            confidence = 0.0

        return {"answer": answer.strip(), "sources": sources, "confidence": confidence}


# 全局管道
_rag_pipeline = RAGPipeline()


def get_rag_pipeline() -> RAGPipeline:
    return _rag_pipeline
