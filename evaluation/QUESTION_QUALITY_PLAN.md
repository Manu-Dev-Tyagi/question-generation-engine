# Question quality evaluation

The cases in `question_design_cases.json` are synthetic smoke tests, not a teacher-approved dataset or evidence of educational effectiveness. They cover multiple subjects, all supported formats, mixed topics and different skills and styles.

For each generated question, check the source, answer and format, then independently review:

1. Is the answer correct and derivable from the supplied source or clearly stated hypothetical data?
2. Are all requested topics meaningfully necessary?
3. Does the question require the specified skill and style rather than merely using the label?
4. Are marks, expected answer length and difficulty appropriate?
5. For MCQs and assertion–reason, is there exactly one defensible answer? For numerical questions, check the calculation independently. For matching, verify the mapping.

Record pass, fail or uncertain and the reason for each criterion. Teacher review is the acceptance authority; structural checks and model opinions are advisory. Maintain a separate, permission-cleared set of teacher-reviewed questions for style examples. Keep future held-out evaluation cases separate from prompt examples, avoid copying, and report outcomes by subject and format.

Compare changes on the same cases before claiming improvement. These nine cases are a functional smoke test; the project still needs a larger, independently reviewed benchmark before it can report meaningful quality scores or consider fine-tuning.
