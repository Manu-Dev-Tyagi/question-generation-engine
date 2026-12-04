import unittest

from qge.paper_quality import repetition_findings


class RepetitionFindingsTests(unittest.TestCase):
    def test_cross_paper_similar_wording_is_advisory(self):
        records = [
            {"paper_id": "unit", "slot": {"id": "q1", "topics": ["stomata"], "skill": "explain"},
             "item": {"question": "Guard cells control the opening and closing of stomatal pores."}},
            {"paper_id": "final", "slot": {"id": "q4", "topics": ["stomata"], "skill": "explain"},
             "item": {"question": "Guard cells control the opening and closing of stomatal pores in plants."}},
        ]
        findings = repetition_findings(records)
        self.assertEqual(findings[0]["status"], "needs_teacher_review")
        self.assertIn("similar wording", findings[0]["signals"])
        self.assertIn("same assigned topics and skill", findings[0]["signals"])

    def test_different_questions_are_not_automatically_flagged(self):
        records = [
            {"paper_id": "one", "slot": {"id": "q1", "topics": ["plants"], "skill": "recall"},
             "item": {"question": "Which gas is released by green plants during photosynthesis?"}},
            {"paper_id": "two", "slot": {"id": "q2", "topics": ["circulation"], "skill": "apply"},
             "item": {"question": "How does blood move from the lungs to the heart?"}},
        ]
        self.assertEqual(repetition_findings(records), [])

    def test_rejects_oversized_input(self):
        with self.assertRaises(ValueError):
            repetition_findings([{}] * 101)


if __name__ == "__main__":
    unittest.main()
