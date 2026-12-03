import copy
import unittest

from qge.core import ValidationError, validate_plan
from qge.gemini_quality_review import review_quality
from test_core import PLAN, ITEMS


def verdict(verdict="fits"):
    return {"verdict": verdict, "reason": "Reason"}


def findings():
    return {"items": [{"slot_id": sid, "concept": verdict("uncertain"), "bloom": verdict(), "marks": verdict()}
                      for sid in ("s1", "s2")]}


class QualityReviewTests(unittest.TestCase):
    def test_concepts_optional_but_unique_when_supplied(self):
        plan = copy.deepcopy(PLAN)
        plan["slots"][0]["concept"] = " Light energy "
        plan["slots"][1]["concept"] = "light   ENERGY"
        with self.assertRaises(ValidationError):
            validate_plan(plan)
        plan["slots"][1]["concept"] = "Water uptake"
        validate_plan(plan)

    def test_quality_review_is_advisory_and_does_not_change_items(self):
        items = copy.deepcopy(ITEMS)
        response = findings()
        response["items"][0]["marks"] = verdict("concern")
        result = review_quality(PLAN, items, lambda data: response)
        self.assertTrue(result["teacher_review_required"])
        self.assertEqual(result["findings"]["items"][0]["marks"]["verdict"], "concern")
        self.assertEqual(items, ITEMS)

    def test_incomplete_and_unassigned_concept_verdict_rejected(self):
        response = findings()
        response["items"].pop()
        with self.assertRaises(ValueError):
            review_quality(PLAN, ITEMS, lambda data: response)
        response = findings()
        response["items"][0]["concept"] = verdict("fits")
        with self.assertRaises(ValueError):
            review_quality(PLAN, ITEMS, lambda data: response)


if __name__ == "__main__":
    unittest.main()
