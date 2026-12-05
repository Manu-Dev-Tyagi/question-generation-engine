import math
import unittest

from qge.embeddings import DIMENSIONS, embed_texts, validate_embedding


class FakeModel:
    def __init__(self, model_name, *, local_files_only):
        if not local_files_only:
            raise AssertionError("model downloads must be disabled")

    def encode(self, texts, *, normalize_embeddings):
        return [[1.0] + [0.0] * (DIMENSIONS - 1) for _ in texts]


class EmbeddingTests(unittest.TestCase):
    def test_local_only_model_and_json_compatible_vectors(self):
        result = embed_texts(["source passage", "query"], model_factory=FakeModel)
        self.assertEqual(len(result["embeddings"]), 2)
        self.assertEqual(len(result["embeddings"][0]), DIMENSIONS)
        self.assertTrue(result["model_id"])

    def test_invalid_vectors_rejected(self):
        for vector in ([0.0] * DIMENSIONS, [1.0], [math.nan] * DIMENSIONS):
            with self.subTest(vector=vector[:2]), self.assertRaises(ValueError):
                validate_embedding(vector)

    def test_blank_source_rejected(self):
        with self.assertRaises(ValueError):
            embed_texts(["  "], model_factory=FakeModel)


if __name__ == "__main__":
    unittest.main()
