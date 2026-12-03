import io
import json
import unittest

from qge.generation import GenerationRequest, generate_slot
from qge.local_generate import LOCAL_CHAT_URL, local_generator, local_blueprint_proposer
from qge.blueprint import build_blueprint, preflight_blueprint
from test_blueprint import REQUEST, proposer
from test_core import PLAN, ITEMS


class LocalGeneratorTests(unittest.TestCase):
    def test_calls_only_loopback_and_returns_valid_draft(self):
        captured = []
        def transport(request, timeout):
            captured.append((request, timeout))
            return io.BytesIO(json.dumps({"done": True, "message": {"content": json.dumps(ITEMS["s1"])}}).encode())
        result = generate_slot(PLAN, "s1", lambda req: local_generator(req, model="local-model:1", transport=transport))
        self.assertEqual(result.status, "code_checked")
        request, timeout = captured[0]
        body = json.loads(request.data)
        self.assertEqual(request.full_url, LOCAL_CHAT_URL)
        self.assertFalse(body["stream"])
        self.assertEqual(body["format"], "json")
        self.assertEqual(timeout, 40)
        self.assertNotIn("teacher_approved", result.item)

    def test_local_topic_suggestions_still_pass_blueprint_validation(self):
        def transport(request, timeout):
            response = {"done": True, "message": {"content": json.dumps(proposer({}))}}
            return io.BytesIO(json.dumps(response).encode())
        blueprint = build_blueprint(REQUEST, lambda payload: local_blueprint_proposer(
            payload, model="local-model:1", transport=transport))
        self.assertTrue(preflight_blueprint(blueprint)["valid"])
        self.assertEqual(blueprint["plan"]["slots"][1]["topics"], ["Monsoon rain", "Irrigation"])

    def test_suggestions_are_batched_and_truncation_is_rejected(self):
        calls = []
        def transport(request, timeout):
            body = json.loads(request.data)
            data = json.loads(body["messages"][1]["content"])
            calls.append(len(data["slots"]))
            response = {"done": True, "message": {"content": json.dumps({"suggestions": []})}}
            return io.BytesIO(json.dumps(response).encode())
        local_blueprint_proposer({"sources": [], "slots": [{}] * 9}, model="m", transport=transport)
        self.assertEqual(calls, [4, 4, 1])
        def truncated(request, timeout):
            return io.BytesIO(b'{"done":true,"done_reason":"length","message":{"content":"{}"}}')
        with self.assertRaises(ValueError):
            local_blueprint_proposer({"sources": [], "slots": [{}]}, model="m", transport=truncated)

    def test_failed_response_never_becomes_verified(self):
        def transport(request, timeout):
            return io.BytesIO(b'{"done":false,"message":{"content":"{}"}}')
        result = generate_slot(PLAN, "s1", lambda req: local_generator(req, model="m", transport=transport))
        self.assertEqual(result.status, "unverified")

    def test_invalid_model_rejected_without_network(self):
        called = []
        with self.assertRaises(ValueError):
            local_generator(GenerationRequest({}, "source", ()), model="qwen3:cloud", transport=lambda *args, **kwargs: called.append(1))
        self.assertEqual(called, [])


if __name__ == "__main__":
    unittest.main()
