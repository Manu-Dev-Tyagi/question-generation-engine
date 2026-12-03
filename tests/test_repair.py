import copy
import unittest

from qge.core import ValidationError
from qge.repair import repair_item
from test_core import PLAN, ITEMS


class RepairTests(unittest.TestCase):
    def test_only_target_replaced_and_prior_approval_removed(self):
        paper = {"plan": copy.deepcopy(PLAN), "items": copy.deepcopy(ITEMS), "quality_review": {"old": True}}
        original = copy.deepcopy(paper)
        calls = []
        def generator(request):
            calls.append(request)
            return copy.deepcopy(ITEMS["s1"])
        result = repair_item(paper, "s1", ["Improve Bloom level"], generator)
        changed = result["paper"]
        self.assertEqual(paper, original)
        self.assertEqual(changed["items"]["s2"], ITEMS["s2"])
        self.assertEqual(changed["items"]["s1"]["version"], 2)
        self.assertNotIn("teacher_approved", changed["items"]["s1"])
        self.assertNotIn("quality_review", changed)
        self.assertIn("Improve Bloom level", calls[0].feedback)
        self.assertFalse(changed["review"]["ready_for_paper_review"])

    def test_failed_repair_leaves_paper_unchanged(self):
        paper = {"plan": copy.deepcopy(PLAN), "items": copy.deepcopy(ITEMS)}
        old = copy.deepcopy(paper)
        result = repair_item(paper, "s1", ["Fix"], lambda request: {"bad": True})
        self.assertIsNone(result["paper"])
        self.assertEqual(paper, old)

    def test_invalid_feedback_rejected(self):
        with self.assertRaises(ValidationError):
            repair_item({"plan": PLAN, "items": ITEMS}, "s1", [], lambda request: {})


if __name__ == "__main__":
    unittest.main()
