import io
import json
import unittest

from qge.generation import GenerationRequest, generate_slot
from qge.openai_generate import openai_generator
from test_core import PLAN, ITEMS


class OpenAIGeneratorTests(unittest.TestCase):
    def test_request_and_response_flow(self):
        seen = []

        def transport(request, timeout):
            seen.append((request, timeout))
            body = {"status": "completed", "output": [{"type": "message", "content": [
                {"type": "output_text", "text": json.dumps(ITEMS["s1"])}]}]}
            return io.BytesIO(json.dumps(body).encode())

        result = generate_slot(PLAN, "s1", lambda request: openai_generator(
            request, api_key="test-key", model="test-model", transport=transport))
        self.assertEqual(result.status, "code_checked")
        self.assertNotIn("teacher_approved", result.item)
        http_request, timeout = seen[0]
        payload = json.loads(http_request.data)
        self.assertEqual(payload["model"], "test-model")
        self.assertFalse(payload["store"])
        self.assertEqual(timeout, 60)
        self.assertIn("source", json.loads(payload["input"].split("Data: ", 1)[1]))

    def test_retry_sends_failed_draft_to_provider(self):
        payloads = []
        def transport(request, timeout):
            payload = json.loads(request.data)
            payloads.append(json.loads(payload["input"].split("Data: ", 1)[1]))
            item = dict(ITEMS["s1"])
            if len(payloads) == 1:
                item["quote"] = "not in source"
            body = {"status": "completed", "output": [{"type": "message", "content": [
                {"type": "output_text", "text": json.dumps(item)}]}]}
            return io.BytesIO(json.dumps(body).encode())
        result = generate_slot(PLAN, "s1", lambda request: openai_generator(
            request, api_key="test-key", model="test-model", transport=transport))
        self.assertEqual(result.status, "code_checked")
        self.assertEqual(payloads[1]["previous_item"]["quote"], "not in source")
        self.assertTrue(payloads[1]["feedback"])

    def test_incomplete_response_is_not_accepted(self):
        def transport(request, timeout):
            return io.BytesIO(b'{"status":"incomplete","output":[]}')
        with self.assertRaises(ValueError):
            openai_generator(GenerationRequest({}, "source", ()), api_key="test", model="test", transport=transport)


if __name__ == "__main__":
    unittest.main()
