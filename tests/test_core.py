import copy
import unittest
from decimal import Decimal

from qge.core import ValidationError, allocate_bloom, review_paper, validate_plan


WEIGHTS = {"remember": "0.5", "understand": "0.5", "apply": "0", "analyze": "0", "evaluate": "0"}
PLAN = {
    "total_marks": "3",
    "bloom_weights": WEIGHTS,
    "sources": [{"id": "src-1", "text": "Plants use light to make food."}],
    "slots": [
        {"id": "s1", "type": "mcq", "marks": "1", "bloom": "remember", "source_id": "src-1"},
        {"id": "s2", "type": "short_answer", "marks": "2", "bloom": "understand", "source_id": "src-1"},
    ],
}
ITEMS = {
    "s1": {"question": "What do plants use?", "answer": "Light", "quote": "Plants use light",
           "options": ["Light", "Sound", "Heat", "Wind"], "version": 1,
           "approved_version": 1, "teacher_approved": True, "reviewer": "Teacher"},
    "s2": {"question": "What do plants make?", "answer": "Food", "quote": "make food",
           "version": 1, "approved_version": 1, "teacher_approved": True, "reviewer": "Teacher"},
}


class PlanningTests(unittest.TestCase):
    def test_largest_remainder_is_stable_and_conserves_count(self):
        weights = {level: "0.2" for level in WEIGHTS}
        result = allocate_bloom(7, weights)
        self.assertEqual(list(result.values()), [2, 2, 1, 1, 1])
        self.assertEqual(sum(result.values()), 7)

    def test_invalid_weights_are_rejected(self):
        for bad in (None, {**WEIGHTS, "remember": "NaN"}, {**WEIGHTS, "remember": "0.4"}):
            with self.subTest(bad=bad), self.assertRaises(ValidationError):
                allocate_bloom(2, bad)

    def test_exact_decimal_marks(self):
        plan = copy.deepcopy(PLAN)
        plan["slots"][0]["marks"] = "0.1"
        plan["slots"][1]["marks"] = "0.2"
        plan["total_marks"] = "0.3"
        self.assertEqual(Decimal(validate_plan(plan)["total_marks"]), Decimal("0.3"))

    def test_missing_source_or_wrong_quota_blocks_plan(self):
        for field, value in (("source_id", "missing"), ("bloom", "apply")):
            plan = copy.deepcopy(PLAN)
            plan["slots"][0][field] = value
            with self.subTest(field=field), self.assertRaises(ValidationError):
                validate_plan(plan)


class ReviewTests(unittest.TestCase):
    def test_duplicate_questions_block_paper_review_even_if_approved(self):
        items = copy.deepcopy(ITEMS)
        items["s2"]["question"] = "  WHAT   do plants USE?  "
        result = review_paper(PLAN, items)
        self.assertEqual(result["duplicate_question_slots"], [["s1", "s2"]])
        self.assertFalse(result["ready_for_paper_review"])

    def test_coverage_distinguishes_planned_valid_and_approved(self):
        plan = copy.deepcopy(PLAN)
        plan["sources"].append({"id": "unused", "text": "Unused source."})
        items = copy.deepcopy(ITEMS)
        items["s2"]["teacher_approved"] = False
        result = review_paper(plan, items)
        self.assertEqual(result["source_coverage"], [
            {"source_id": "src-1", "planned_slots": 2, "structurally_valid_items": 2, "approved_items": 1},
            {"source_id": "unused", "planned_slots": 0, "structurally_valid_items": 0, "approved_items": 0},
        ])

    def test_unknown_items_block_readiness(self):
        items = copy.deepcopy(ITEMS)
        items["typo"] = copy.deepcopy(items["s1"])
        result = review_paper(PLAN, items)
        self.assertEqual(result["unexpected_item_ids"], ["typo"])
        self.assertFalse(result["ready_for_paper_review"])

    def test_paper_still_needs_separate_signoff(self):
        result = review_paper(PLAN, ITEMS)
        self.assertTrue(result["ready_for_paper_review"])
        self.assertFalse(result["paper_approved"])

    def test_missing_items_and_stale_approval_block_readiness(self):
        items = copy.deepcopy(ITEMS)
        items["s1"]["version"] = 2
        del items["s2"]
        result = review_paper(PLAN, items)
        self.assertFalse(result["ready_for_paper_review"])
        self.assertTrue(result["items"][1]["errors"])

    def test_mcq_rejects_all_or_none_of_the_above(self):
        for option in ("All of the above", "NONE of the ABOVE."):
            items = copy.deepcopy(ITEMS)
            items["s1"]["options"][3] = option
            result = review_paper(PLAN, items)
            self.assertIn("MCQ options must not use all or none of the above", result["items"][0]["errors"])
            self.assertFalse(result["ready_for_paper_review"])

    def test_bad_quote_and_mcq_answer_are_reported(self):
        items = copy.deepcopy(ITEMS)
        items["s1"]["quote"] = "Invented quote"
        items["s1"]["answer"] = "Unknown"
        errors = review_paper(PLAN, items)["items"][0]["errors"]
        self.assertEqual(len(errors), 2)


if __name__ == "__main__":
    unittest.main()
