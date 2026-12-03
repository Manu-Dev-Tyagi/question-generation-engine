import io
import json
import unittest

from qge.generation import GenerationRequest, generate_slot
from qge.gemini_generate import gemini_generator
from test_core import PLAN, ITEMS


class GeminiGeneratorTests(unittest.TestCase):
    def test_generation_passes_structural_checks_and_removes_approval(self):
        calls = []

        def transport(request, timeout):
            calls.append((request, timeout))
            result = {"candidates": [{"finishReason": "STOP", "content": {"parts": [
                {"text": json.dumps(ITEMS["s1"])}]}}]}
            return io.BytesIO(json.dumps(result).encode())

        result = generate_slot(PLAN, "s1", lambda request: gemini_generator(
            request, api_key="test-key", model="gemini-test", transport=transport))
        self.assertEqual(result.status, "code_checked")
        self.assertNotIn("teacher_approved", result.item)
        request, timeout = calls[0]
        payload = json.loads(request.data)
        self.assertEqual(payload["generationConfig"]["responseMimeType"], "application/json")
        self.assertEqual(json.loads(payload["contents"][0]["parts"][0]["text"])["source"], PLAN["sources"][0]["text"])
        self.assertEqual(timeout, 60)
        self.assertNotIn("test-key", request.full_url)

    def test_incomplete_response_is_rejected(self):
        def transport(request, timeout):
            return io.BytesIO(b'{"candidates":[{"finishReason":"MAX_TOKENS"}]}')
        with self.assertRaises(ValueError):
            gemini_generator(GenerationRequest({}, "source", ()), api_key="test", model="test", transport=transport)

    def test_invalid_model_does_not_make_request(self):
        with self.assertRaises(ValueError):
            gemini_generator(GenerationRequest({}, "source", ()), api_key="test", model="../test")


if __name__ == "__main__":
    unittest.main()
