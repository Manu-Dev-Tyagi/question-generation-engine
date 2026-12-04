import copy
import unittest
from unittest.mock import patch

from qge.core import ValidationError, check_item, review_paper, validate_plan
from qge.generation import generate_slot
from qge.marking import draft_marking_schemes, marking_is_current
from qge.gemini_generate import gemini_generator


def example():
    sources = [{"id": "plants", "title": "Plants", "text": "Roots absorb water. Leaves exchange gases."},
               {"id": "animals", "title": "Animals", "text": "Blood carries oxygen. Lungs exchange gases."},
               {"id": "unused", "text": "A secret outside the assigned documents."}]
    slot = {"id": "q1", "source_id": "plants", "source_ids": ["plants", "animals"],
            "type": "short_answer", "bloom": "understand", "marks": "2",
            "topics": ["plant gas exchange", "animal gas exchange"], "require_evidence_and_marking": True}
    plan = {"sources": sources, "slots": [slot], "total_marks": "2",
            "bloom_weights": {"remember": "0", "understand": "1", "apply": "0", "analyze": "0", "evaluate": "0"}}
    item = {"question": "Compare gas exchange in plants and animals.", "answer": "Leaves and lungs exchange gases.",
            "quote": "Leaves exchange gases.", "evidence": [
                {"topic": "plant gas exchange", "source_id": "plants", "quote": "Leaves exchange gases."},
                {"topic": "animal gas exchange", "source_id": "animals", "quote": "Lungs exchange gases."}],
            "marking_points": [{"criterion": "Plants", "marks": "1"}, {"criterion": "Animals", "marks": "1"}]}
    return plan, item


class MultiSourceTests(unittest.TestCase):
    def test_multi_source_generation_and_coverage(self):
        plan, item = example()
        calls = []
        def generator(request):
            calls.append(request)
            return item
        result = generate_slot(plan, "q1", generator)
        self.assertEqual(result.status, "code_checked")
        self.assertEqual([s["id"] for s in calls[0].source_documents], ["plants", "animals"])
        self.assertNotIn("unused", [s["id"] for s in calls[0].source_documents])
        self.assertEqual(calls[0].source_text, plan["sources"][0]["text"])
        report = review_paper(plan, {"q1": result.item})
        self.assertEqual([x["planned_slots"] for x in report["source_coverage"]], [1, 1, 0])
        self.assertFalse(report["paper_approved"])

    def test_gemini_receives_only_selected_document_fields(self):
        plan, item = example()
        plan["sources"][0]["private_metadata"] = "must not be sent"
        seen = {}
        def fake_json(instructions, data, **kwargs):
            seen.update({"instructions": instructions, "data": data})
            return item
        with patch("qge.gemini_generate.gemini_json", fake_json):
            result = generate_slot(plan, "q1", lambda request: gemini_generator(request, api_key="test", model="test"))
        self.assertEqual(result.status, "code_checked")
        self.assertEqual([source["id"] for source in seen["data"]["sources"]], ["plants", "animals"])
        self.assertNotIn("private_metadata", seen["data"]["sources"][0])
        self.assertIn("source_id", seen["instructions"])

    def test_quotes_must_match_the_named_assigned_document(self):
        plan, item = example()
        slot, sources = plan["slots"][0], plan["sources"]
        item["evidence"][1]["source_id"] = "plants"
        self.assertIn("evidence quote does not occur in assigned source", check_item(slot, sources, item))
        item["evidence"][1] = {"topic": "animal gas exchange", "source_id": "unused",
                               "quote": "A secret outside the assigned documents."}
        self.assertIn("evidence source_id must be an assigned source", check_item(slot, sources, item))

    def test_multi_source_requires_identity_on_every_evidence_entry(self):
        plan, item = example()
        del item["evidence"][1]["source_id"]
        self.assertIn("each evidence passage needs an assigned source_id", check_item(plan["slots"][0], plan["sources"], item))

    def test_top_level_quote_tracks_first_evidence_and_can_come_from_second_source(self):
        plan, item = example()
        item["evidence"].reverse()
        item["quote"] = item["evidence"][0]["quote"]
        self.assertEqual(check_item(plan["slots"][0], plan["sources"], item), [])
        item["quote"] = "Leaves exchange gases."
        self.assertIn("quote must match the first evidence passage", check_item(plan["slots"][0], plan["sources"], item))

    def test_plan_rejects_duplicate_missing_and_unassigned_sources(self):
        original, _ = example()
        for ids in (["plants", "plants"], ["animals"], ["plants", "unknown"], []):
            plan = copy.deepcopy(original)
            plan["slots"][0]["source_ids"] = ids
            with self.subTest(ids=ids), self.assertRaises(ValidationError):
                validate_plan(plan)

    def test_single_source_legacy_item_needs_no_source_id_in_evidence(self):
        plan, item = example()
        slot = plan["slots"][0]
        del slot["source_ids"]
        slot["topics"] = ["plant gas exchange"]
        item["evidence"] = [{"topic": "plant gas exchange", "quote": "Leaves exchange gases."}]
        self.assertEqual(check_item(slot, plan["sources"][0], item), [])

    def test_marking_scheme_invalidated_when_secondary_source_changes(self):
        plan, item = example()
        item["version"] = 1
        items = {"q1": item}
        schemes = draft_marking_schemes(plan, items, lambda _: {
            "items": [{"slot_id": "q1", "points": [
                {"criterion": "Plants", "marks": "1"}, {"criterion": "Animals", "marks": "1"}]}]})
        scheme = schemes["schemes"]["q1"]
        self.assertTrue(marking_is_current(plan, items, "q1", scheme))
        plan["sources"][1]["text"] += " Additional context."
        self.assertFalse(marking_is_current(plan, items, "q1", scheme))


if __name__ == "__main__":
    unittest.main()
