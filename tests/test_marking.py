import copy
import unittest

from qge.core import ValidationError
from qge.marking import draft_marking_schemes, marking_is_current
from test_core import PLAN, ITEMS


def response():
    return {"items": [{"slot_id": "s1", "points": [{"criterion": "Select light", "marks": "1"}]},
                      {"slot_id": "s2", "points": [{"criterion": "Food", "marks": "0.5"},
                                                     {"criterion": "Explanation", "marks": "1.5"}]}]}


class MarkingTests(unittest.TestCase):
    def test_exact_allocations_and_version_binding(self):
        seen = []
        result = draft_marking_schemes(PLAN, ITEMS, lambda data: seen.append(data) or response())
        self.assertEqual(result["schemes"]["s2"]["total_marks"], "2.0")
        self.assertTrue(result["teacher_review_required"])
        self.assertNotIn("teacher_approved", seen[0]["items"]["s1"])
        changed = copy.deepcopy(ITEMS)
        changed["s2"]["answer"] = "Different answer"
        self.assertTrue(marking_is_current(PLAN, ITEMS, "s2", result["schemes"]["s2"]))
        self.assertFalse(marking_is_current(PLAN, changed, "s2", result["schemes"]["s2"]))
        changed_result = draft_marking_schemes(PLAN, changed, lambda _: response())
        self.assertNotEqual(result["schemes"]["s2"]["content_sha256"], changed_result["schemes"]["s2"]["content_sha256"])

    def test_invalid_allocations_and_missing_slots_rejected(self):
        for mutation in ("sum", "duplicate", "missing", "boolean"):
            data = response()
            if mutation == "sum": data["items"][1]["points"][0]["marks"] = "1"
            if mutation == "duplicate": data["items"][1]["points"][1]["criterion"] = "Food"
            if mutation == "missing": data["items"].pop()
            if mutation == "boolean": data["items"][0]["points"][0]["marks"] = True
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                draft_marking_schemes(PLAN, ITEMS, lambda _: data)

    def test_invalid_draft_rejected_before_model(self):
        with self.assertRaises(ValidationError):
            draft_marking_schemes(PLAN, {}, lambda _: self.fail("model called"))


if __name__ == "__main__":
    unittest.main()
