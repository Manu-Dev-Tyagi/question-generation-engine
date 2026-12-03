"""Authenticated, low-volume source ingestion and vector search for Supabase."""

import hashlib
import json
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from .embeddings import DEFAULT_MODEL, embed_texts, validate_embedding


class SourceStoreError(Exception):
    """The source service rejected a request or could not be reached."""


class SourceStore:
    """Use a publishable key and an end-user access token; RLS remains active."""

    def __init__(self, project_url, publishable_key, access_token, *, transport=urlopen):
        parsed = urlsplit(project_url)
        if (parsed.scheme != "https" or not parsed.hostname
                or not re.fullmatch(r"[a-z0-9]+\.supabase\.co", parsed.hostname)
                or parsed.username or parsed.password or parsed.port
                or parsed.path not in ("", "/") or parsed.query or parsed.fragment):
            raise ValueError("project_url must be an HTTPS Supabase project URL")
        if not isinstance(publishable_key, str) or not publishable_key.strip():
            raise ValueError("publishable key is required")
        if not isinstance(access_token, str) or not access_token.strip():
            raise ValueError("user access token is required")
        self._base_url = project_url.rstrip("/")
        self._publishable_key = publishable_key
        self._access_token = access_token
        self._transport = transport

    def _rpc(self, name, data):
        request = Request(
            self._base_url + "/rest/v1/rpc/" + name,
            data=json.dumps(data, allow_nan=False).encode("utf-8"),
            headers={"apikey": self._publishable_key,
                     "Authorization": "Bearer " + self._access_token,
                     "Content-Type": "application/json"},
            method="POST",
        )
        try:
            with self._transport(request, timeout=30) as response:
                return json.load(response)
        except (HTTPError, URLError, OSError, ValueError) as exc:
            raise SourceStoreError("Supabase request failed; check access and input") from exc

    def ingest(self, *, title, parser_version, chunks, model_name=DEFAULT_MODEL, embedder=embed_texts):
        """Embed pre-checked passages locally, then save the complete source atomically."""
        if not isinstance(title, str) or not title.strip():
            raise ValueError("title is required")
        if not isinstance(parser_version, str) or not parser_version.strip():
            raise ValueError("parser_version is required")
        if not isinstance(chunks, list) or not 1 <= len(chunks) <= 50:
            raise ValueError("provide between 1 and 50 chunks")
        clean = []
        for chunk in chunks:
            if not isinstance(chunk, dict):
                raise ValueError("each chunk must be an object")
            content = chunk.get("content")
            page = chunk.get("pdf_page")
            printed_page = chunk.get("printed_page")
            if not isinstance(content, str) or not content.strip() or len(content) > 10000:
                raise ValueError("chunk content must contain 1 to 10000 characters")
            if page is not None and (type(page) is not int or page < 1):
                raise ValueError("pdf_page must be a positive integer")
            if printed_page is not None and not isinstance(printed_page, str):
                raise ValueError("printed_page must be a string")
            clean.append({"content": content, "pdf_page": page, "printed_page": printed_page})
        # Page metadata contributes to the identity so page-range changes cannot reuse a parse.
        canonical = json.dumps(clean, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
        result = embedder([chunk["content"] for chunk in clean], model_name=model_name)
        if result.get("model_id") != model_name or len(result.get("embeddings", [])) != len(clean):
            raise ValueError("embedding model or count does not match the request")
        payload = [{**chunk, "embedding": validate_embedding(vector)}
                   for chunk, vector in zip(clean, result["embeddings"])]
        return self._rpc("ingest_source", {"document_title": title, "document_hash": digest,
                         "parser_version": parser_version, "embedding_model": model_name, "chunks": payload})

    def search(self, query, *, model_name=DEFAULT_MODEL, limit=5, embedder=embed_texts):
        if not isinstance(query, str) or not query.strip():
            raise ValueError("query is required")
        if type(limit) is not int or not 1 <= limit <= 20:
            raise ValueError("limit must be an integer between 1 and 20")
        result = embedder([query], model_name=model_name)
        if result.get("model_id") != model_name or len(result.get("embeddings", [])) != 1:
            raise ValueError("embedding model or count does not match the request")
        vector = validate_embedding(result["embeddings"][0])
        return self._rpc("match_source_chunks", {"query_embedding": vector,
                         "embedding_model": model_name, "match_count": limit})
