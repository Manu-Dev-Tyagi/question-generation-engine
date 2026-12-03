import unittest

from qge.core import (QUESTION_FORMATS, QUESTION_SKILLS, QUESTION_STYLES, ValidationError,
                      check_item, validate_question_design)


class QuestionDesignTests(unittest.TestCase):
    def test_every_supported_format_has_compatible_type(self):
        for question_format in QUESTION_FORMATS:
            kind = "mcq" if question_format in ("mcq", "assertion_reason") else "short_answer"
            for skill, style in zip(QUESTION_SKILLS, QUESTION_STYLES * 2):
                with self.subTest(question_format=question_format, skill=skill, style=style):
                    validate_question_design({"type": kind, "format": question_format,
                                              "skill": skill, "style": style})
            with self.assertRaises(ValidationError):
                validate_question_design({"type": "short_answer" if kind == "mcq" else "mcq",
                                          "format": question_format})

    def test_format_specific_structural_checks(self):
        source = {"text": "The approved source sentence."}
        cases = [
            ("assertion_reason", "mcq", "What is the answer?", "Assertion: A. Reason: B."),
            ("matching", "short_answer", "Match these items.", "Match Column A: 1, 2 with Column B: a, b."),
            ("fill_blank", "short_answer", "Describe the statement.", "Complete the sentence: _____."),
        ]
        for question_format, kind, bad, good in cases:
            item = {"question": bad, "answer": "A", "quote": source["text"]}
            if kind == "mcq":
                item["options"] = ["A", "B", "C", "D"]
            slot = {"type": kind, "format": question_format}
            with self.subTest(question_format=question_format):
                self.assertTrue(check_item(slot, source, item))
                item["question"] = good
                self.assertEqual(check_item(slot, source, item), [])

    def test_legacy_questions_do_not_need_new_dimensions(self):
        validate_question_design({"type": "short_answer"})
        self.assertEqual(check_item({"type": "short_answer"}, {"text": "Source."},
                                    {"question": "Why?", "answer": "Because.", "quote": "Source."}), [])


if __name__ == "__main__":
    unittest.main()
