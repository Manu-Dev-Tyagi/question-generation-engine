# Paper quality review checks

The paper preview shows advisory checks after questions are drafted. Teachers decide whether a warning applies; no quality heuristic approves or blocks a question.

Checks flag potentially unrequested rubric details, source references students might not receive, missing numerical working, high-mark calculations that may be too simple, sparsely described high-mark extended answers, strongly skewed MCQ answer positions, and noticeably longer correct options. These checks use wording and counts, not semantic grading. They can miss issues and can raise false positives. The existing evidence and marking-total validation remains separate.

Planned-topic coverage counts distinct topics with at least one question draft. It does not establish whether a draft adequately assesses a topic or whether the plan covers the teacher's syllabus. The teacher must compare the plan with their actual syllabus.

Run the local review harness against an exported Question Studio JSON draft:

```sh
node --import tsx scripts/evaluate-paper-quality.ts /path/to/draft.json
```

The command prints topic counts and advisory findings as JSON and exits successfully for valid drafts even when findings exist. Invalid draft files return a nonzero exit status. It makes no model calls.

Regression tests cover representative rubric, numerical, option-balance, source-reference and coverage cases. These tests check the warnings, not physics accuracy or assessment quality. The signed-in portal test additionally loaded the previously generated 80-mark physics paper and displayed the warnings. A live, single-question generation test returned a worked answer but still triggered the numerical marks warning.

## Multiple-choice generation and balancing

If a model returns invalid multiple-choice structure, the portal retries once with an explicit formatting instruction; this can consume one additional model request. It does not retry quota or authentication failures. A second failure is surfaced and existing drafts are retained.

When correct-answer positions are skewed, teachers can choose **Balance unreviewed MCQ options**. The action reorders only plain unreviewed MCQs without detected option-order references; reviewed questions, repaired questions, assertion–reason formats and potentially order-dependent wording are skipped. Answer text remains unchanged and changed draft versions are incremented. Teachers must still review meaning and distractors after any change.
