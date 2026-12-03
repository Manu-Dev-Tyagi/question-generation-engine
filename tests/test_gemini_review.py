import copy
import unittest

from qge.core import ValidationError
from qge.gemini_review import review_semantics
from test_core import PLAN, ITEMS


class SemanticReviewTests(unittest.TestCase):
    def test_findings_are_advisory_and_review_metadata_is_not_sent(self):
        items = copy.deepcopy(ITEMS)
        seen = []
        findings = {"overlaps": [{"slot_ids": ["s1", "s2"], "reason": "Same fact"}],
                    "uncovered_concepts": [{"source_id": "src-1", "concept": "Another fact"}], "notes": []}
        result = review_semantics(PLAN, items, lambda data: seen.append(data) or findings)
        self.assertTrue(result["teacher_review_required"])
        self.assertEqual(result["findings"], findings)
        self.assertNotIn("teacher_approved", seen[0]["items"]["s1"])
        self.assertEqual(items, ITEMS)

    def test_invalid_or_unknown_findings_are_rejected(self):
        for findings in ({"overlaps": [{"slot_ids": ["s1", "bad"], "reason": "Same"}], "uncovered_concepts": [], "notes": []},
                         {"overlaps": [], "uncovered_concepts": [{"source_id": "bad", "concept": "x"}], "notes": []},
                         {"overlaps": [], "uncovered_concepts": [], "notes": [], "approved": True}):
            with self.subTest(findings=findings), self.assertRaises(ValueError):
                review_semantics(PLAN, ITEMS, lambda data: findings)

    def test_incomplete_draft_never_calls_reviewer(self):
        with self.assertRaises(ValidationError):
            review_semantics(PLAN, {}, lambda data: self.fail("reviewer called"))


if __name__ == "__main__":
    unittest.main()
