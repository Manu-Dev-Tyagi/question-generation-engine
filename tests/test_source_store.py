import io
import json
import unittest

from qge.embeddings import DIMENSIONS
from qge.source_store import SourceStore


def fake_embedder(texts, *, model_name):
    return {"model_id": model_name, "embeddings": [[1.0] + [0.0] * (DIMENSIONS - 1) for _ in texts]}


class SourceStoreTests(unittest.TestCase):
    def setUp(self):
        self.requests = []
        def transport(request, timeout):
            self.requests.append((request, timeout))
            return io.BytesIO(b'"source-id"')
        self.store = SourceStore("https://abc123.supabase.co", "public-key", "user-jwt", transport=transport)

    def test_ingest_uses_atomic_rpc_and_preserves_provenance(self):
        result = self.store.ingest(title="Book", parser_version="manual-v1", chunks=[
            {"content": "Passage", "pdf_page": 4, "printed_page": "ii"}], embedder=fake_embedder)
        self.assertEqual(result, "source-id")
        request, timeout = self.requests[0]
        data = json.loads(request.data)
        self.assertTrue(request.full_url.endswith("/rpc/ingest_source"))
        self.assertEqual(data["chunks"][0]["printed_page"], "ii")
        self.assertEqual(len(data["chunks"][0]["embedding"]), 384)
        self.assertEqual(request.get_header("Authorization"), "Bearer user-jwt")
        self.assertEqual(timeout, 30)

    def test_search_sends_query_vector_and_model(self):
        self.store.search("a query", limit=2, embedder=fake_embedder)
        request, _ = self.requests[0]
        self.assertTrue(request.full_url.endswith("/rpc/match_source_chunks"))
        self.assertEqual(json.loads(request.data)["match_count"], 2)

    def test_invalid_input_does_not_request_or_embed(self):
        with self.assertRaises(ValueError):
            self.store.ingest(title="Book", parser_version="v1", chunks=[{"content": "text", "pdf_page": True}], embedder=fake_embedder)
        self.assertFalse(self.requests)

    def test_rejects_untrusted_project_endpoint(self):
        with self.assertRaises(ValueError):
            SourceStore("https://example.com", "key", "token")


if __name__ == "__main__":
    unittest.main()
