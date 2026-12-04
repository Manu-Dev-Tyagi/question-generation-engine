import unittest

from qge.benchmark_reviews import CRITERIA, summarize_reviews


class BenchmarkReviewTests(unittest.TestCase):
    def test_pending_and_uncertain_are_not_counted_as_passes(self):
        ratings = {criterion: "pass" for criterion in CRITERIA}
        ratings["correctness"] = "uncertain"
        report = summarize_reviews({"cases": [
            {"id": "reviewed", "review": {"reviewer": "Teacher", "ratings": ratings}},
            {"id": "pending", "review": None},
        ]})
        self.assertEqual(report["counts"]["correctness"]["uncertain"], 1)
        self.assertEqual(report["counts"]["correctness"]["pass"], 0)
        self.assertEqual(report["counts"]["correctness"]["pending"], 1)

    def test_rejects_model_claimed_review_without_reviewer(self):
        with self.assertRaisesRegex(ValueError, "reviewer"):
            summarize_reviews({"cases": [{"id":"one", "review":{"ratings":{}}}]})


if __name__ == "__main__":
    unittest.main()
