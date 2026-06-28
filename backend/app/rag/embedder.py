"""文本向量化 —— 使用千问 Embedding API"""
import hashlib
import json
import time
from pathlib import Path

import httpx
from app.core.config import settings

CACHE_DIR = Path("data/embedding_cache")
CACHE_DIR.mkdir(parents=True, exist_ok=True)


def _cache_key(text: str) -> str:
    return hashlib.md5(text.encode()).hexdigest()


def embed_texts(texts: list[str]) -> list[list[float]]:
    """将文本列表转换为向量列表（带缓存）"""
    # 检查缓存
    uncached = []
    uncached_indices = []
    results = [None] * len(texts)

    for i, text in enumerate(texts):
        key = _cache_key(text)
        cache_file = CACHE_DIR / f"{key}.json"
        if cache_file.exists():
            try:
                results[i] = json.loads(cache_file.read_text())
                continue
            except Exception:
                pass
        uncached.append(text)
        uncached_indices.append(i)

    if not uncached:
        return results  # type: ignore

    # 调用千问 Embedding API
    embeddings = _call_embedding_api(uncached)

    # 缓存 + 填充结果
    for j, idx in enumerate(uncached_indices):
        vec = embeddings[j]
        results[idx] = vec
        key = _cache_key(uncached[j])
        (CACHE_DIR / f"{key}.json").write_text(json.dumps(vec))

    return results  # type: ignore


def _call_embedding_api(texts: list[str]) -> list[list[float]]:
    """调用千问 Embedding API（OpenAI 兼容格式）"""
    cfg = None
    if settings.QWEN_API_KEY and settings.QWEN_API_KEY != "your-qwen-api-key":
        cfg = {"key": settings.QWEN_API_KEY, "url": settings.QWEN_BASE_URL}
    elif settings.DEEPSEEK_API_KEY and settings.DEEPSEEK_API_KEY != "your-deepseek-api-key":
        cfg = {"key": settings.DEEPSEEK_API_KEY, "url": settings.DEEPSEEK_BASE_URL}
    else:
        # 无 API 时回退到简单的词频向量
        return _fallback_embed(texts)

    url = f"{cfg['url']}/embeddings"
    headers = {"Authorization": f"Bearer {cfg['key']}", "Content-Type": "application/json"}

    all_embeddings = []
    batch_size = 10
    for batch_start in range(0, len(texts), batch_size):
        batch = texts[batch_start : batch_start + batch_size]
        body = {"model": "text-embedding-v3", "input": batch}
        try:
            with httpx.Client(timeout=60.0) as client:
                resp = client.post(url, headers=headers, json=body)
                resp.raise_for_status()
                data = resp.json()
                for item in data["data"]:
                    all_embeddings.append(item["embedding"])
        except Exception:
            # 回退
            fallback = _fallback_embed(batch)
            all_embeddings.extend(fallback)

    return all_embeddings


def _fallback_embed(texts: list[str]) -> list[list[float]]:
    """无 API 时的简单词频向量（768 维伪向量用于占位）"""
    results = []
    for text in texts:
        vec = [0.0] * 768
        chars = set(text)
        for c in chars:
            idx = hash(c) % 768
            vec[idx] += 1.0
        # 归一化
        norm = sum(v * v for v in vec) ** 0.5
        if norm > 0:
            vec = [v / norm for v in vec]
        results.append(vec)
    return results
