import io
import json
import unittest

from qge.core import ValidationError
from qge.local_api import Handler, dispatch, runtime_status
from test_blueprint import REQUEST, proposer
from test_core import PLAN, ITEMS


class LocalApiTests(unittest.TestCase):
    def test_runtime_requires_an_installed_non_cloud_model(self):
        self.assertFalse(runtime_status("x:cloud")["available"])
        def transport(request, timeout):
            self.assertEqual(request.full_url, "http://127.0.0.1:11434/api/tags")
            return io.BytesIO(b'{"models":[{"name":"free:latest"}]}')
        self.assertTrue(runtime_status("free:latest", transport)["available"])
        self.assertFalse(runtime_status("missing", transport)["available"])
        def remote(request, timeout):
            return io.BytesIO(b'{"models":[{"name":"free:latest","remote_host":"example"}]}')
        self.assertFalse(runtime_status("free:latest", remote)["available"])

    def test_suggestions_are_validated_and_generated_drafts_are_not_approved(self):
        suggested = dispatch("/suggest", {"request": REQUEST}, "model", suggest=lambda payload, model: proposer(payload))
        self.assertTrue(suggested["preflight"]["valid"])
        result = dispatch("/generate-slot", {"plan": PLAN, "slot_id": "s1"}, "model",
                          generate=lambda request, model: dict(ITEMS["s1"]))
        self.assertEqual(result["status"], "code_checked")
        self.assertNotIn("teacher_approved", result["item"])

    def test_untrusted_origins_and_hosts_are_rejected(self):
        handler = object.__new__(Handler)
        for origin, host, expected in (("http://localhost:3000", "localhost:8765", True),
                                       ("http://evil.test", "localhost:8765", False),
                                       ("null", "127.0.0.1:8765", False),
                                       ("http://localhost:3000", "evil.test:8765", False),
                                       (None, "localhost:8765", False)):
            handler.headers = {"Origin": origin, "Host": host}
            self.assertEqual(handler._trusted(), expected)

    def test_invalid_feedback_and_unknown_operation_are_rejected(self):
        with self.assertRaises(ValidationError):
            dispatch("/generate-slot", {"plan": PLAN, "slot_id": "s1", "feedback": " "}, "model")
        with self.assertRaises(ValidationError):
            dispatch("/unexpected", {}, "model")


if __name__ == "__main__":
    unittest.main()
