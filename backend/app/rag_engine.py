"""
轻量化 RAG 引擎 — 专为知识图谱设计
- 文档分章分节
- 倒排索引检索
- 字符 N-gram + Jaccard 相似度
- 自动关联建议
"""

import re
import math
from collections import defaultdict
from dataclasses import dataclass, field


# ==================== 文本分块 ====================


def chunk_by_chapters(text: str) -> list[dict]:
    """
    按章节结构分块，支持：
    - 第X章 / 第X节 / Chapter X
    - # / ## / ### Markdown 标题
    - 连续的段落块（无标题时回退）
    返回 [{"title": str, "content": str, "index": int}]
    """
    # 章节分隔模式
    chapter_pattern = re.compile(
        r"(?:^|\n)\s*"
        r"(?:"
        r"第[一二三四五六七八九十\d]+[章节]|"       # 第X章、第X节
        r"Chapter\s+\d+|"                            # Chapter 1
        r"#{1,3}\s+|"                                  # Markdown headers
        r"[一二三四五六七八九十]、|"                    # 一、二、
        r"\d+[\.\、]"                                    # 1. 2.
        r")"
        r"\s*[^\n]*",
        re.MULTILINE,
    )

    # 按标题分割
    parts = chapter_pattern.split(text)
    titles = chapter_pattern.findall(text)

    chunks = []
    if titles:
        # 第一个 part 是标题前的内容（如果有的话）
        start_idx = 0
        if parts[0].strip():
            chunks.append({"title": "前言", "content": parts[0].strip(), "index": 0})
            start_idx = 1

        for i, title in enumerate(titles):
            content = parts[start_idx + i + 1].strip() if start_idx + i + 1 < len(parts) else ""
            if content or title.strip():
                chunks.append({
                    "title": title.strip().lstrip("#").strip(),
                    "content": content,
                    "index": len(chunks),
                })
    else:
        # 无标题回退：按段落组
        paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
        for i in range(0, len(paragraphs), 3):
            chunk_text = "\n\n".join(paragraphs[i : i + 3])
            chunks.append({
                "title": f"段落 {i // 3 + 1}",
                "content": chunk_text,
                "index": len(chunks),
            })

    return chunks


# ==================== 字符 N-gram 工具 ====================


def char_ngrams(text: str, n: int = 2) -> set[str]:
    """生成字符 N-gram 集合（对中文友好）"""
    text = text.strip()
    if len(text) < n:
        return {text}
    return {text[i : i + n] for i in range(len(text) - n + 1)}


def jaccard_similarity(set_a: set[str], set_b: set[str]) -> float:
    """Jaccard 相似度"""
    if not set_a or not set_b:
        return 0.0
    intersection = len(set_a & set_b)
    union = len(set_a | set_b)
    return intersection / union if union > 0 else 0.0


def keyword_overlap_score(keywords: list[str], text: str) -> float:
    """关键词覆盖率分数"""
    if not keywords:
        return 0.0
    hits = sum(1 for kw in keywords if kw in text)
    return hits / len(keywords)


# ==================== 倒排索引 ====================


@dataclass
class KPIndex:
    """知识点倒排索引 — 快速检索"""

    # ngram → set of kp_ids
    ngram_index: dict[str, set[str]] = field(default_factory=lambda: defaultdict(set))
    # kp_id → {name, subject, description, ngrams}
    kp_store: dict[str, dict] = field(default_factory=dict)

    def add(self, kp_id: str, name: str, subject: str, description: str = "") -> None:
        """索引一个知识点"""
        text = f"{name} {subject} {description}"
        ngrams = char_ngrams(text, 2)
        for ng in ngrams:
            self.ngram_index[ng].add(kp_id)
        self.kp_store[kp_id] = {
            "id": kp_id,
            "name": name,
            "subject": subject,
            "description": description,
            "ngrams": ngrams,
        }

    def remove(self, kp_id: str) -> None:
        """移除索引"""
        if kp_id in self.kp_store:
            for ng in self.kp_store[kp_id]["ngrams"]:
                self.ngram_index[ng].discard(kp_id)
            del self.kp_store[kp_id]

    def search(self, query: str, top_k: int = 5) -> list[dict]:
        """
        检索与 query 最相关的知识点。
        返回 [{kp_id, name, subject, score}]
        """
        query_ngrams = char_ngrams(query, 2)
        if not query_ngrams:
            return []

        # 找到候选
        candidates: dict[str, float] = defaultdict(float)
        for ng in query_ngrams:
            for kp_id in self.ngram_index.get(ng, set()):
                candidates[kp_id] += 1.0

        # Jaccard 重排序
        results = []
        for kp_id, overlap in candidates.items():
            kp = self.kp_store.get(kp_id)
            if kp:
                score = jaccard_similarity(query_ngrams, kp["ngrams"])
                results.append({
                    "kp_id": kp_id,
                    "name": kp["name"],
                    "subject": kp["subject"],
                    "description": kp.get("description", ""),
                    "score": round(score, 4),
                })

        results.sort(key=lambda x: x["score"], reverse=True)
        return results[:top_k]


# ==================== 全局索引实例 ====================

# 进程级全局索引（简单方案，生产环境用 Redis）
_global_kp_index = KPIndex()


def get_kp_index() -> KPIndex:
    return _global_kp_index


def rebuild_index_from_db(session) -> None:
    """从数据库重建知识点索引（启动时调用）"""
    from app.models import KnowledgePoint
    from sqlmodel import select as sql_select

    kps = session.exec(sql_select(KnowledgePoint)).all()
    index = get_kp_index()
    for kp in kps:
        index.add(
            kp_id=str(kp.id),
            name=kp.name,
            subject=kp.subject,
            description=kp.description or "",
        )


# ==================== RAG 分析管道 ====================


@dataclass
class RAGResult:
    """RAG 分析结果"""

    chunks: list[dict]
    extracted_kps: list[dict]
    matched_kps: list[dict]  # 匹配到的已有知识点
    suggested_relations: list[dict]  # 建议的新关系
    new_kp_suggestions: list[dict]  # 建议创建的新知识点


def analyze_with_rag(
    text: str,
    existing_kp_index: KPIndex,
    subject_hint: str = "",
) -> RAGResult:
    """
    完整的 RAG 分析管道：
    1. 分块
    2. 每个块提取候选知识点
    3. 匹配已有知识点
    4. 建议关联和新节点
    """
    # Step 1: 分块
    chunks = chunk_by_chapters(text)

    # Step 2: 从所有块提取知识点候选
    from app.knowledge_extractor import extract_knowledge_points, detect_subject

    all_extracted = []
    subject = subject_hint or detect_subject(text)

    for chunk in chunks:
        kps = extract_knowledge_points(chunk["content"])
        for kp in kps:
            kp["chunk_index"] = chunk["index"]
            kp["chunk_title"] = chunk["title"]
            if not kp.get("subject"):
                kp["subject"] = subject
        all_extracted.extend(kps)

    # Step 3: 匹配已有知识点
    matched = []
    seen_matched = set()
    for kp in all_extracted:
        candidates = existing_kp_index.search(kp["name"], top_k=3)
        for c in candidates:
            if c["score"] > 0.3 and c["kp_id"] not in seen_matched:
                matched.append({
                    **c,
                    "extracted_name": kp["name"],
                    "chunk_title": kp.get("chunk_title", ""),
                })
                seen_matched.add(c["kp_id"])

    # Step 4: 建议关联
    suggested_relations = []
    for i, m1 in enumerate(matched):
        for j, m2 in enumerate(matched):
            if i >= j:
                continue
            if m1["chunk_title"] == m2["chunk_title"]:
                suggested_relations.append({
                    "source_kp_id": m1["kp_id"],
                    "source_name": m1["name"],
                    "target_kp_id": m2["kp_id"],
                    "target_name": m2["name"],
                    "reason": f"同属'{m1['chunk_title']}'章节",
                })

    # Step 5: 未匹配的新知识点建议
    new_suggestions = []
    matched_names = {m["extracted_name"] for m in matched}
    for kp in all_extracted:
        if kp["name"] not in matched_names and kp["confidence"] >= 0.6:
            new_suggestions.append(kp)

    return RAGResult(
        chunks=chunks,
        extracted_kps=all_extracted,
        matched_kps=matched,
        suggested_relations=suggested_relations,
        new_kp_suggestions=new_suggestions,
    )
