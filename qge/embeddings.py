"""Local embedding preparation for the Supabase pgvector POC.

The model must already be available locally. This module makes no API requests
and intentionally refuses to download models during application execution.
"""

import math

DIMENSIONS = 384
DEFAULT_MODEL = "sentence-transformers/all-MiniLM-L6-v2"


def validate_embedding(vector):
    """Return a finite non-zero 384-dimensional vector suitable for cosine search."""
    if len(vector) != DIMENSIONS:
        raise ValueError(f"embedding must have {DIMENSIONS} dimensions")
    result = [float(value) for value in vector]
    if not all(math.isfinite(value) for value in result) or not any(result):
        raise ValueError("embedding must be finite and non-zero")
    return result


def embed_texts(texts, model_name=DEFAULT_MODEL, *, model_factory=None):
    """Encode text locally, returning JSON-serializable vectors and model ID."""
    if not isinstance(texts, list) or not texts or any(not isinstance(text, str) or not text.strip() for text in texts):
        raise ValueError("texts must be a non-empty list of non-empty strings")
    if not isinstance(model_name, str) or not model_name.strip():
        raise ValueError("model_name must be a non-empty string")
    if model_factory is None:
        try:
            from sentence_transformers import SentenceTransformer
        except ImportError as exc:
            raise RuntimeError("install sentence-transformers and cache the model locally first") from exc
        model_factory = SentenceTransformer
    model = model_factory(model_name, local_files_only=True)
    vectors = model.encode(texts, normalize_embeddings=True)
    if len(vectors) != len(texts):
        raise ValueError("model returned an unexpected number of embeddings")
    return {"model_id": model_name, "embeddings": [validate_embedding(vector) for vector in vectors]}
