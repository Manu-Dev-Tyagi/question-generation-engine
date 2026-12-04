import unittest

from qge.core import check_item, validate_plan, ValidationError
from qge.generation import generate_slot


class EvidenceAndMarkingTests(unittest.TestCase):
    def setUp(self):
        self.source = {"id": "source", "text": "Roots absorb water. Leaves release water."}
        self.slot = {"id": "q1", "type": "short_answer", "bloom": "understand",
                     "source_id": "source", "topics": ["Roots", "Leaves"], "marks": "1.5",
                     "require_evidence_and_marking": True}
        self.item = {"question": "What do roots and leaves do?", "answer": "Roots absorb water and leaves release it.",
                     "quote": "Roots absorb water.",
                     "evidence": [{"topic": "roots", "quote": "Roots absorb water."},
                                  {"topic": "Leaves", "quote": "Leaves release water."}],
                     "marking_points": [{"criterion": "Root uptake", "marks": "0.5"},
                                        {"criterion": "Leaf release", "marks": "1"}]}

    def test_multiple_noncontiguous_passages_and_fractional_marks(self):
        self.assertEqual(check_item(self.slot, self.source, self.item), [])

    def test_missing_topic_and_fabricated_evidence_are_rejected(self):
        self.item["evidence"] = [{"topic": "Roots", "quote": "Roots release water."}]
        findings = check_item(self.slot, self.source, self.item)
        self.assertIn("evidence must cover every assigned topic", findings)
        self.assertIn("evidence quote does not occur in assigned source", findings)

    def test_duplicate_passage_and_bad_allocations_are_rejected(self):
        self.item["evidence"].append(dict(self.item["evidence"][0]))
        self.item["marking_points"][0]["marks"] = True
        findings = check_item(self.slot, self.source, self.item)
        self.assertIn("duplicate evidence passage", findings)
        self.assertIn("marking point marks must be positive finite numbers", findings)
        self.assertIn("marking point marks must sum to assigned marks", findings)

    def test_legacy_item_remains_valid_without_strict_flag(self):
        self.slot.pop("require_evidence_and_marking")
        self.item.pop("evidence")
        self.item.pop("marking_points")
        self.assertEqual(check_item(self.slot, self.source, self.item), [])

    def test_strict_slot_rejects_missing_details(self):
        self.item.pop("evidence")
        self.item.pop("marking_points")
        self.assertTrue(any("evidence" in error for error in check_item(self.slot, self.source, self.item)))
        self.assertTrue(any("marking_points" in error for error in check_item(self.slot, self.source, self.item)))

    def test_insufficient_source_is_not_approved_or_retried(self):
        plan = {"sources": [self.source], "slots": [self.slot], "total_marks": "1.5",
                "bloom_weights": {"remember": "0", "understand": "1", "apply": "0", "analyze": "0", "evaluate": "0"}}
        calls = []
        def generator(request):
            calls.append(request)
            return {"status": "insufficient_source", "reason": "unsafe model text"}
        result = generate_slot(plan, "q1", generator)
        self.assertEqual(result.status, "insufficient_source")
        self.assertIsNone(result.item)
        self.assertEqual(len(calls), 1)
        self.assertNotIn("unsafe model text", str(result.errors))

    def test_nonboolean_strict_flag_rejected(self):
        self.slot["require_evidence_and_marking"] = "yes"
        plan = {"sources": [self.source], "slots": [self.slot], "total_marks": "1.5",
                "bloom_weights": {"remember": "0", "understand": "1", "apply": "0", "analyze": "0", "evaluate": "0"}}
        with self.assertRaises(ValidationError):
            validate_plan(plan)


if __name__ == "__main__":
    unittest.main()
