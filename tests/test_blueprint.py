import copy
import unittest

from qge.blueprint import build_blueprint, preflight_blueprint
from qge.core import ValidationError, validate_plan


REQUEST = {
    "total_marks": "3",
    "bloom_weights": {"remember": "0.5", "understand": "0.5", "apply": "0", "analyze": "0", "evaluate": "0"},
    "sources": [{"id": "s1", "text": "Monsoon rain supports agriculture. Irrigation can reduce dependence on rainfall."}],
    "type_specs": [{"type": "mcq", "count": 1, "marks": "1"},
                   {"type": "short_answer", "count": 1, "marks": "2"}],
}


def proposer(payload):
    return {"suggestions": [
        {"slot_id": "q1", "source_id": "s1", "topics": ["Monsoon rain"], "difficulty": "easy",
         "source_quote": "Monsoon rain supports agriculture.", "reason": "Checks recall."},
        {"slot_id": "q2", "source_id": "s1", "topics": ["Monsoon rain", "Irrigation"], "difficulty": "medium",
         "source_quote": "Irrigation can reduce dependence on rainfall.", "reason": "Links two concepts."},
    ]}


class BlueprintTests(unittest.TestCase):
    def test_fixed_allocation_and_repeated_topics_are_valid(self):
        original = copy.deepcopy(REQUEST)
        def hostile(payload):
            payload["slots"][0]["marks"] = "100"
            payload["sources"][0]["text"] = "modified"
            return proposer(payload)
        blueprint = build_blueprint(REQUEST, hostile)
        self.assertEqual(REQUEST, original)
        self.assertEqual(blueprint["status"], "suggested")
        self.assertEqual([slot["marks"] for slot in blueprint["plan"]["slots"]], ["1", "2"])
        self.assertEqual([slot["bloom"] for slot in blueprint["plan"]["slots"]], ["remember", "understand"])
        self.assertTrue(preflight_blueprint(blueprint)["valid"])
        self.assertNotIn("teacher_approved", blueprint)

    def test_invalid_marks_rejected_before_proposer_call(self):
        request = copy.deepcopy(REQUEST)
        request["total_marks"] = "4"
        called = []
        with self.assertRaises(ValidationError):
            build_blueprint(request, lambda payload: called.append(payload))
        self.assertEqual(called, [])

    def test_untrusted_proposer_cannot_change_slot_type(self):
        def bad(payload):
            result = proposer(payload)
            result["suggestions"][0]["type"] = "short_answer"
            return result
        with self.assertRaises(ValidationError):
            build_blueprint(REQUEST, bad)

    def test_missing_duplicate_and_bad_quote_rejected(self):
        for failure in ("missing", "duplicate", "quote"):
            def bad(payload):
                result = proposer(payload)
                if failure == "missing":
                    result["suggestions"].pop()
                elif failure == "duplicate":
                    result["suggestions"][1]["slot_id"] = "q1"
                else:
                    result["suggestions"][0]["source_quote"] = "Unrelated invented quote"
                return result
            with self.subTest(failure=failure), self.assertRaises(ValidationError):
                build_blueprint(REQUEST, bad)

    def test_invalid_topics_and_difficulty_rejected(self):
        for field, value in (("topics", []), ("topics", ["Rain", " rain "]), ("difficulty", "impossible")):
            def bad(payload):
                result = proposer(payload)
                result["suggestions"][0][field] = value
                return result
            with self.subTest(field=field, value=value), self.assertRaises(ValidationError):
                build_blueprint(REQUEST, bad)

    def test_preflight_reports_edited_counts_and_totals(self):
        blueprint = build_blueprint(REQUEST, proposer)
        changed = copy.deepcopy(blueprint)
        changed["plan"]["slots"][0]["type"] = "short_answer"
        self.assertIn("question type counts differ from the request", preflight_blueprint(changed)["errors"])
        changed = copy.deepcopy(blueprint)
        changed["plan"]["slots"][0]["marks"] = "2"
        changed["plan"]["total_marks"] = "4"
        self.assertIn("total marks differ from the requested total", preflight_blueprint(changed)["errors"])

    def test_preflight_requires_real_quote_and_current_bloom_weights(self):
        changed = build_blueprint(REQUEST, proposer)
        changed["plan"]["slots"][0]["source_quote"] = "invented"
        self.assertFalse(preflight_blueprint(changed)["valid"])
        changed = build_blueprint(REQUEST, proposer)
        changed["plan"]["bloom_weights"] = {"remember": "1", "understand": "0", "apply": "0", "analyze": "0", "evaluate": "0"}
        self.assertFalse(preflight_blueprint(changed)["valid"])

    def test_suggested_marks_are_advisory_and_do_not_change_allocation(self):
        def varied(payload):
            result = proposer(payload)
            result["suggestions"][0]["suggested_marks"] = "2"
            return result
        blueprint = build_blueprint(REQUEST, varied)
        self.assertEqual(blueprint["plan"]["slots"][0]["marks"], "1")
        self.assertEqual(blueprint["plan"]["slots"][0]["suggested_marks"], "2")
        self.assertTrue(preflight_blueprint(blueprint)["valid"])
        blueprint["plan"]["slots"][0]["marks"] = "2"
        blueprint["plan"]["total_marks"] = "4"
        self.assertIn("total marks differ from the requested total", preflight_blueprint(blueprint)["errors"])

    def test_suggested_marks_must_be_finite_positive_and_bounded(self):
        for value in ("0", "-1", "NaN", "101", True):
            def bad(payload):
                result = proposer(payload)
                result["suggestions"][0]["suggested_marks"] = value
                return result
            with self.subTest(value=value), self.assertRaises(ValidationError):
                build_blueprint(REQUEST, bad)

    def test_topic_and_explanation_limits(self):
        for field, value in (("topics", ["x" * 201]), ("reason", "x" * 501)):
            def bad(payload):
                result = proposer(payload)
                result["suggestions"][0][field] = value
                return result
            with self.subTest(field=field), self.assertRaises(ValidationError):
                build_blueprint(REQUEST, bad)

    def test_legacy_concept_plan_stays_supported(self):
        blueprint = build_blueprint(REQUEST, proposer)
        legacy = copy.deepcopy(blueprint["plan"])
        for slot in legacy["slots"]:
            slot["concept"] = slot.pop("topics")[-1]
            slot.pop("difficulty")
        self.assertEqual(validate_plan(legacy)["slot_count"], 2)

    def test_question_dimensions_are_preserved_and_fixed(self):
        request = copy.deepcopy(REQUEST)
        request["type_specs"][0].update(format="assertion_reason", skill="argue", style="source")
        request["type_specs"][1].update(format="numerical", skill="calculate", style="real_world")

        def untrusted(payload):
            self.assertEqual(payload["slots"][0]["format"], "assertion_reason")
            payload["slots"][0]["skill"] = "recall"
            return proposer(payload)

        blueprint = build_blueprint(request, untrusted)
        first, second = blueprint["plan"]["slots"]
        self.assertEqual((first["format"], first["skill"], first["style"]), ("assertion_reason", "argue", "source"))
        self.assertEqual((second["format"], second["skill"], second["style"]), ("numerical", "calculate", "real_world"))
        self.assertTrue(preflight_blueprint(blueprint)["valid"])

    def test_different_formats_can_share_a_base_type(self):
        request = copy.deepcopy(REQUEST)
        request["type_specs"] = [{"type": "short_answer", "format": "numerical", "count": 1, "marks": "1"},
                                 {"type": "short_answer", "format": "long_answer", "count": 1, "marks": "2"}]
        blueprint = build_blueprint(request, proposer)
        self.assertEqual(blueprint["requirements"]["type_counts"], {"short_answer": 2})
        self.assertTrue(preflight_blueprint(blueprint)["valid"])

    def test_same_format_can_have_different_marks(self):
        request = copy.deepcopy(REQUEST)
        request["type_specs"] = [{"type": "short_answer", "format": "numerical", "count": 1, "marks": "1"},
                                 {"type": "short_answer", "format": "numerical", "count": 1, "marks": "2"}]
        blueprint = build_blueprint(request, proposer)
        self.assertEqual([slot["marks"] for slot in blueprint["plan"]["slots"]], ["1", "2"])
        self.assertTrue(preflight_blueprint(blueprint)["valid"])

    def test_unknown_or_mismatched_question_dimensions_are_rejected(self):
        for field, value in (("format", "invented"), ("format", "numerical"),
                             ("skill", "unknown"), ("style", "unknown")):
            request = copy.deepcopy(REQUEST)
            request["type_specs"][0][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValidationError):
                build_blueprint(request, proposer)


if __name__ == "__main__":
    unittest.main()
