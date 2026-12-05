import copy
import json
from pathlib import Path
import unittest

from qge.core import ValidationError
from qge.evaluate_review import evaluate

CASES = json.loads((Path(__file__).parent.parent / "evaluation/semantic_examples.json").read_text())["cases"]


class EvaluationTests(unittest.TestCase):
    def test_scores_pairs_and_hides_labels_from_reviewer(self):
        calls = []
        def reviewer(data):
            calls.append(data)
            overlaps = [{"slot_ids": ["s1", "s2"], "reason": "Same"}] if len(calls) == 1 else []
            return {"overlaps": overlaps, "uncovered_concepts": [], "notes": []}
        result = evaluate(CASES, reviewer)
        self.assertEqual(result["overlap_pair_metrics"]["true_positives"], 1)
        self.assertEqual(result["overlap_pair_metrics"]["recall"], 1)
        self.assertEqual(result["overlap_pair_metrics"]["precision"], 1)
        self.assertNotIn("expected_overlap_pairs", str(calls))

    def test_failure_is_not_counted_as_missed(self):
        def broken(data):
            raise RuntimeError("provider secret")
        result = evaluate(CASES, broken)
        self.assertEqual(result["failed_cases"], 2)
        self.assertEqual(result["overlap_pair_metrics"]["false_negatives"], 0)
        self.assertIsNone(result["overlap_pair_metrics"]["recall"])
        self.assertNotIn("secret", str(result))

    def test_bad_labels_rejected_before_any_calls(self):
        cases = copy.deepcopy(CASES)
        cases[1]["expected_overlap_pairs"] = [["s1", "missing"]]
        with self.assertRaises(ValidationError):
            evaluate(cases, lambda data: self.fail("reviewer called"))


if __name__ == "__main__":
    unittest.main()
