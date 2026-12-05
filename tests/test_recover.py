import copy
import unittest

from qge.core import ValidationError
from qge.recover import recover_missing
from test_core import PLAN, ITEMS


class RecoveryTests(unittest.TestCase):
    def test_only_missing_recovered_and_existing_approval_preserved(self):
        paper = {"plan": copy.deepcopy(PLAN), "items": {"s1": copy.deepcopy(ITEMS["s1"])},
                 "generation": {"s1": {"status": "code_checked"}, "s2": {"status": "unverified"}},
                 "advisory_reviews": {"old": True}}
        original = copy.deepcopy(paper)
        calls = []
        def generate(request):
            calls.append(request.slot["id"])
            return copy.deepcopy(ITEMS[request.slot["id"]])
        result = recover_missing(paper, generate)
        self.assertEqual(calls, ["s2"])
        self.assertEqual(result["items"]["s1"], original["items"]["s1"])
        self.assertNotIn("teacher_approved", result["items"]["s2"])
        self.assertFalse(result["review"]["ready_for_paper_review"])
        self.assertEqual(result["recovery"]["recovered"], ["s2"])
        self.assertNotIn("advisory_reviews", result)
        self.assertEqual(paper, original)

    def test_failed_recovery_preserves_items_and_reports_failure(self):
        paper = {"plan": copy.deepcopy(PLAN), "items": {"s1": copy.deepcopy(ITEMS["s1"])}}
        result = recover_missing(paper, lambda request: {"question": "incomplete"}, max_repairs=0)
        self.assertNotIn("s2", result["items"])
        self.assertEqual(result["recovery"]["failed"], ["s2"])
        self.assertEqual(result["items"]["s1"], ITEMS["s1"])

    def test_existing_invalid_question_never_overwritten(self):
        paper = {"plan": copy.deepcopy(PLAN), "items": copy.deepcopy(ITEMS)}
        paper["items"]["s2"]["answer"] = ""
        result = recover_missing(paper, lambda request: self.fail("model called"))
        self.assertEqual(result["items"]["s2"]["answer"], "")
        self.assertTrue(result["review"]["items"][1]["errors"])
        self.assertEqual(result["recovery"]["attempted"], [])

    def test_invalid_arguments_rejected_before_calls(self):
        paper = {"plan": PLAN, "items": {"unknown": {}}}
        with self.assertRaises(ValidationError):
            recover_missing(paper, lambda request: self.fail("model called"))


if __name__ == "__main__":
    unittest.main()
