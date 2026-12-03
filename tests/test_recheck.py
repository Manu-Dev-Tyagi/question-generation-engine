import copy
import unittest

from qge.core import ValidationError
from qge.recheck import fingerprint_paper, recheck_paper
from test_core import PLAN, ITEMS


def semantics(data):
    return {"overlaps": [], "uncovered_concepts": [], "notes": []}


def quality(data):
    def result(verdict):
        return {"verdict": verdict, "reason": "Example"}
    return {"items": [{"slot_id": slot["id"], "concept": result("uncertain"),
                        "bloom": result("fits"), "marks": result("concern")} for slot in data["slots"]]}


class RecheckTests(unittest.TestCase):
    def test_both_reviews_and_teacher_approval_unchanged(self):
        items = copy.deepcopy(ITEMS)
        plan = copy.deepcopy(PLAN)
        result = recheck_paper(plan, items, semantics, quality)
        self.assertEqual(result["status"], "complete")
        self.assertTrue(result["teacher_review_required"])
        self.assertEqual(result["reviews"]["quality"]["findings"]["items"][0]["marks"]["verdict"], "concern")
        self.assertEqual(items, ITEMS)
        self.assertEqual(plan, PLAN)
        changed = copy.deepcopy(items)
        changed["s1"]["question"] += " changed"
        self.assertNotEqual(result["content_sha256"], fingerprint_paper(plan, changed))

    def test_failed_review_is_reported_without_losing_other(self):
        def broken(data):
            raise RuntimeError("provider secret")
        result = recheck_paper(PLAN, ITEMS, broken, quality)
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["reviews"]["semantic"]["status"], "failed")
        self.assertEqual(result["reviews"]["quality"]["status"], "completed")
        self.assertNotIn("provider secret", str(result))

    def test_incomplete_draft_rejected_before_call(self):
        with self.assertRaises(ValidationError):
            recheck_paper(PLAN, {}, lambda data: self.fail("reviewer called"), quality)


if __name__ == "__main__":
    unittest.main()
