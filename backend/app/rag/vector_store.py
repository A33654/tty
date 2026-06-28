"""向量存储 —— 内存 Numpy + 文件持久化"""
import json
import pickle
from pathlib import Path

import numpy as np

STORE_PATH = Path("data/vector_store.pkl")
STORE_PATH.parent.mkdir(parents=True, exist_ok=True)


class VectorStore:
    def __init__(self):
        self.chunks: list[dict] = []  # [{text, doc_id, chunk_idx, metadata}]
        self.vectors: np.ndarray | None = None  # shape: (n_chunks, dim)

    def add(self, chunks: list[dict], vectors: list[list[float]]):
        """添加文档块及其向量"""
        self.chunks.extend(chunks)
        new_vecs = np.array(vectors, dtype=np.float32)
        if self.vectors is None:
            self.vectors = new_vecs
        else:
            self.vectors = np.vstack([self.vectors, new_vecs])
        self._save()

    def search(self, query_vector: list[float], top_k: int = 5) -> list[dict]:
        """余弦相似度检索"""
        if self.vectors is None or len(self.chunks) == 0:
            return []

        q = np.array(query_vector, dtype=np.float32)
        # 归一化
        q_norm = q / (np.linalg.norm(q) + 1e-8)
        v_norm = self.vectors / (np.linalg.norm(self.vectors, axis=1, keepdims=True) + 1e-8)

        scores = np.dot(v_norm, q_norm)
        top_indices = np.argsort(scores)[::-1][:top_k]

        results = []
        for idx in top_indices:
            score = float(scores[idx])
            if score < 0.2:  # 相似度阈值
                continue
            chunk = dict(self.chunks[idx])
            chunk["score"] = round(score, 4)
            results.append(chunk)
        return results

    def clear(self):
        self.chunks = []
        self.vectors = None
        if STORE_PATH.exists():
            STORE_PATH.unlink()

    def _save(self):
        try:
            data = {
                "chunks": self.chunks,
                "vectors": self.vectors.tobytes() if self.vectors is not None else None,
                "shape": self.vectors.shape if self.vectors is not None else None,
            }
            with open(STORE_PATH, "wb") as f:
                pickle.dump(data, f)
        except Exception:
            pass

    def load(self):
        if not STORE_PATH.exists():
            return
        try:
            with open(STORE_PATH, "rb") as f:
                data = pickle.load(f)
            self.chunks = data["chunks"]
            if data["vectors"] is not None and data["shape"] is not None:
                self.vectors = np.frombuffer(data["vectors"], dtype=np.float32).reshape(data["shape"])
        except Exception:
            pass


# 全局单例
_vector_store = VectorStore()


def get_vector_store() -> VectorStore:
    return _vector_store
