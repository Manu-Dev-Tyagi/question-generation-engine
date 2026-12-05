import copy
import unittest

from qge.core import ValidationError
from qge.generation import generate_paper, generate_slot
from test_core import PLAN, ITEMS


class GenerationTests(unittest.TestCase):
    def test_paper_generates_slots_and_keeps_review_unapproved(self):
        original = copy.deepcopy(PLAN)
        draft = generate_paper(PLAN, lambda request: copy.deepcopy(ITEMS[request.slot["id"]]))
        self.assertEqual(set(draft["items"]), {"s1", "s2"})
        self.assertTrue(all(entry["status"] == "code_checked" for entry in draft["generation"].values()))
        self.assertFalse(draft["review"]["ready_for_paper_review"])
        self.assertNotIn("teacher_approved", draft["items"]["s1"])
        self.assertEqual(PLAN, original)

    def test_paper_passes_earlier_valid_questions_as_untrusted_context(self):
        requests = []
        def generator(request):
            requests.append(copy.deepcopy(request))
            item = copy.deepcopy(ITEMS[request.slot["id"]])
            item["teacher_approved"] = True
            return item
        generate_paper(PLAN, generator)
        self.assertEqual(requests[0].existing_questions, ())
        self.assertEqual(requests[1].existing_questions[0]["question"], ITEMS["s1"]["question"])
        self.assertEqual(set(requests[1].existing_questions[0]), {"question", "topics"})

    def test_failed_question_is_not_given_as_past_context(self):
        requests = []
        def generator(request):
            requests.append(copy.deepcopy(request))
            if request.slot["id"] == "s1":
                return {"question": "Invalid draft"}
            return copy.deepcopy(ITEMS["s2"])
        generate_paper(PLAN, generator, max_repairs=0)
        self.assertEqual(requests[1].existing_questions, ())

    def test_existing_question_context_is_bounded(self):
        with self.assertRaises(ValidationError):
            generate_slot(PLAN, "s1", lambda request: {}, existing_questions=[{"question": "x" * 301, "topics": []}])

    def test_paper_retains_partial_failure_and_detects_duplicates(self):
        def generator(request):
            if request.slot["id"] == "s2":
                raise RuntimeError("provider failed")
            return copy.deepcopy(ITEMS["s1"])
        draft = generate_paper(PLAN, generator)
        self.assertNotIn("s2", draft["items"])
        self.assertEqual(draft["generation"]["s2"]["status"], "unverified")
        self.assertFalse(draft["review"]["ready_for_paper_review"])

        def repeated(request):
            item = copy.deepcopy(ITEMS[request.slot["id"]])
            item["question"] = "Repeated question?"
            return item
        draft = generate_paper(PLAN, repeated)
        self.assertEqual(draft["review"]["duplicate_question_slots"], [["s1", "s2"]])

    def test_valid_output_is_code_checked_but_never_approved(self):
        result = generate_slot(PLAN, "s1", lambda request: copy.deepcopy(ITEMS["s1"]))
        self.assertEqual(result.status, "code_checked")
        self.assertNotIn("teacher_approved", result.item)
        self.assertNotIn("reviewer", result.item)
        self.assertEqual(result.item["version"], 1)

    def test_repair_receives_findings_and_does_not_mutate_plan(self):
        plan = copy.deepcopy(PLAN)
        requests = []

        def generator(request):
            requests.append(request)
            request.slot["marks"] = "999"
            item = copy.deepcopy(ITEMS["s1"])
            if len(requests) == 1:
                item["quote"] = "fabricated"
            return item

        result = generate_slot(plan, "s1", generator)
        self.assertEqual(result.attempts, 2)
        self.assertTrue(requests[1].feedback)
        self.assertEqual(result.status, "code_checked")
        self.assertEqual(plan, PLAN)

    def test_repair_receives_latest_failed_draft_without_approval(self):
        requests = []
        def generator(request):
            requests.append(request)
            item = copy.deepcopy(ITEMS["s1"])
            if len(requests) == 1:
                item["quote"] = "fabricated"
                item["teacher_approved"] = True
            return item
        result = generate_slot(PLAN, "s1", generator)
        self.assertEqual(result.status, "code_checked")
        self.assertEqual(requests[1].previous_item["quote"], "fabricated")
        self.assertNotIn("teacher_approved", requests[1].previous_item)
        self.assertIsNone(requests[0].previous_item)

    def test_repair_receives_new_defect_on_subsequent_attempt(self):
        requests = []
        def generator(request):
            requests.append(request)
            item = copy.deepcopy(ITEMS["s1"])
            if len(requests) == 1:
                item["quote"] = "wrong quote"
            elif len(requests) == 2:
                item["answer"] = "missing answer"
            return item
        result = generate_slot(PLAN, "s1", generator, max_repairs=2)
        self.assertEqual(result.status, "code_checked")
        self.assertEqual(requests[2].previous_item["answer"], "missing answer")
        self.assertIn("MCQ answer must match an option", requests[2].feedback)

    def test_repair_guidance_distinguishes_previous_questions_from_evidence(self):
        plan = copy.deepcopy(PLAN)
        plan["slots"][1].update({"topics": ["plants"], "require_evidence_and_marking": True})
        bad = {"question": "What do plants make?", "answer": "Food",
               "quote": "Which prior question was asked?",
               "evidence": [{"topic": "plants", "quote": "Plants use ... make food."}],
               "marking_points": [{"criterion": "Identifies food", "marks": "2"}]}
        requests = []
        def generator(request):
            requests.append(request)
            return copy.deepcopy(bad)
        result = generate_slot(plan, "s2", generator, max_repairs=1,
                               existing_questions=[{"question": bad["quote"], "topics": []}])
        self.assertEqual(result.status, "unverified")
        self.assertEqual(result.item["quote"], bad["quote"])
        self.assertIn("quote does not occur in assigned source", result.errors)
        self.assertIn("evidence quote does not occur in assigned source", result.errors)
        self.assertEqual(requests[1].previous_item["evidence"], bad["evidence"])
        self.assertTrue(any("Never cite earlier questions" in message for message in requests[1].feedback))
        self.assertTrue(any("non-contiguous excerpts" in message for message in requests[1].feedback))

    def test_exhausted_repair_and_provider_failure_are_unverified(self):
        bad = lambda request: {"question": "incomplete"}
        result = generate_slot(PLAN, "s1", bad, max_repairs=1)
        self.assertEqual(result.attempts, 2)
        self.assertEqual(result.status, "unverified")
        self.assertTrue(result.errors)

        def broken(request):
            raise RuntimeError("secret provider detail")

        result = generate_slot(PLAN, "s1", broken)
        self.assertEqual(result.status, "unverified")
        self.assertNotIn("secret", str(result))

    def test_bad_arguments_are_rejected_before_generator_runs(self):
        for slot_id, repairs in (("missing", 1), ("s1", -1), ("s1", True)):
            with self.subTest(slot_id=slot_id, repairs=repairs), self.assertRaises(ValidationError):
                generate_slot(PLAN, slot_id, lambda request: {}, max_repairs=repairs)


if __name__ == "__main__":
    unittest.main()
