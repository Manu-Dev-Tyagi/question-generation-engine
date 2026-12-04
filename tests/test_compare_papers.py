import json
import tempfile
import unittest
from pathlib import Path

from qge.compare_papers import compare_paths


class ComparePapersTests(unittest.TestCase):
    def test_compares_saved_drafts_and_skips_incomplete_items(self):
        with tempfile.TemporaryDirectory() as directory:
            paths = []
            for index, question in enumerate([
                "Which component in human blood carries oxygen?",
                "Which component carries oxygen in the blood?",
            ]):
                path = Path(directory) / f"{index}.json"
                path.write_text(json.dumps({"plan":{"slots":[
                    {"id":"q1", "topics":["human circulation"], "skill":"recall"},
                    {"id":"q2", "topics":["plants"], "skill":"recall"}]},
                    "items":{"q1":{"question":question}}}), encoding="utf-8")
                paths.append(path)
            report = compare_paths(paths)
            self.assertEqual(report["compared_questions"], 2)
            self.assertEqual(len(report["findings"]), 1)
            self.assertEqual(report["status"], "advisory")

    def test_rejects_duplicate_slot_ids(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "paper.json"
            path.write_text(json.dumps({"plan":{"slots":[{"id":"q1"},{"id":"q1"}]},"items":{}}))
            with self.assertRaisesRegex(ValueError, "duplicate"):
                compare_paths([path, path])


if __name__ == "__main__":
    unittest.main()
