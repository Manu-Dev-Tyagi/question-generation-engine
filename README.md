# Question Generation Engine: POC core

A small local starting point for planning, generating and reviewing a source-backed assessment. It supports single-question generation with Gemini or OpenAI, but does not parse PDFs or publish papers. It uses Python's standard library and requires Python 3.9 or later.

## Run

```sh
python3 -m unittest discover -s tests -v
python3 -m qge examples/manual_poc.json
```

The example deliberately exits with status 1 because no teacher has approved it. Invalid input exits with status 2; structurally checked items with current recorded teacher approvals exit with status 0, indicating readiness for a separate whole-paper review. It never marks a paper approved.

Copy the example JSON to start another draft. Use `snake_case` for field names, question types, Bloom levels and statuses. Slot and source IDs are case-sensitive. Marks and Bloom weights accept decimal strings; weights must sum exactly to 1. Add `reviewer`, `teacher_approved: true`, and `approved_version` only after a teacher reviews the exact item version. This local file is a manual record, not a secure audit trail: change the version and invalidate approval whenever content changes.

Optionally assign a non-empty `concept` string to each slot, as in `examples/ncert_class10/photosynthesis_plan.json`. Assigned concepts must be distinct after case and whitespace normalization. Gemini is instructed to target each concept, but this is not enforced semantically by deterministic checks; different wording can still describe the same concept. Older plans without concepts remain valid.

## What the checks mean

The engine validates marks, Bloom quotas, source IDs, quotation presence and basic MCQ structure. Paper review reports source coverage (planned, structurally valid and teacher-approved counts), unused sources, unknown item IDs, and duplicate question text after Unicode, case and whitespace normalization. Duplicate questions and unknown item IDs block readiness; unused sources are informational. It cannot detect paraphrased duplicates, measure topic coverage, determine whether a quote supports a question, or verify an answer. Teacher review and whole-paper checks remain mandatory. Real textbook use requires authorized content. Do not store student data in this POC.

## Next steps

Agree on the subject, source and pilot success thresholds; build an ingestion-quality experiment and a labelled evaluation set; then add independent content review, durable storage, and semantic duplicate and topic coverage checks before pilot use.

## Single-slot generation interface

`qge.generation.generate_slot(plan, slot_id, generator)` accepts a caller-supplied function that receives a `GenerationRequest` and returns a draft dictionary. Structural failures are passed back as feedback for one repair by default (at most two). Failed or malformed responses remain unverified; passing checks yields `code_checked`, which still requires independent content and teacher review. The model cannot grant its own approval.

The caller must configure provider authentication, timeouts, data permissions, and logging before connecting a real model. The source is untrusted data. This module does not itself call a model or prove that a question is correct.

## Generate a draft with the OpenAI API

OpenAI API usage is billed separately from a ChatGPT/Codex subscription. Create an API key in the [OpenAI Platform](https://platform.openai.com/api-keys), configure API billing if required, and set the key in your terminal (do not put it in the project or share it in chat):

```sh
export OPENAI_API_KEY='your-key-here'
python3 -m qge.openai_generate examples/manual_poc.json s1
```

The command sends the selected source text and slot to OpenAI and may incur API charges. It defaults to `gpt-6.2-sol`; use `--model MODEL` or the `OPENAI_MODEL` environment variable to select another accessible Responses API model. It prints the draft, structural findings and status as JSON. `code_checked` is not teacher approval; independently verify the answer, supporting quotation and suitability. Failed API calls return an unverified result without exposing provider errors. The command does not save or approve the draft.

## Generate a draft with Gemini

Set `GEMINI_API_KEY` in your shell, or load your private local `.env` file if already configured:

```sh
set -a
. ./.env
set +a
python3 -m qge.gemini_generate examples/manual_poc.json s1
```

This sends the selected slot, source text and any validation feedback to Google. API usage may incur charges, and Google’s data-use terms depend on your account tier; send only content you are authorized to share. The default model is `gemini-3.5-flash-lite`; override it with `--model MODEL` or `GEMINI_MODEL`. The result is a draft and requires independent teacher review, even when its status is `code_checked`. It is printed, not saved or approved. Provider failures return `unverified` without revealing provider details.

## Generate a draft paper with Gemini

After loading `GEMINI_API_KEY` as above, run:

```sh
python3 -m qge.gemini_paper examples/paper_plan.json > draft.json
python3 -m qge draft.json
```

Generation makes one request per slot, plus up to one repair request per slot by default; use `--max-repairs 0`, `1`, or `2` to change the limit. Each request sends the assigned source text to Google and may incur charges. The output includes the plan, generated items, per-slot results and a paper review. Exit status 0 means generation passed structural and duplicate checks, not that a teacher approved the paper; status 1 means some generation or paper check failed; status 2 means input or configuration was invalid. The separate review command returns status 1 until every item is approved. The generator does not reuse or preserve any existing items from the input. Redirect output only to a new file: shell redirection overwrites existing files.

## Advisory semantic paper review

For a completed, structurally valid draft, run a separate Gemini review:

```sh
python3 -m qge.gemini_review draft.json
```

The command sends source text, plan slots, and draft questions and answers to Google in a separate request, which may incur charges. The output flags possible concept overlap and potentially uncovered source concepts. It is advisory, not an independent human review or a guarantee of correctness; it can miss or invent findings. The review does not alter the draft or teacher approvals and does not automatically change readiness. Use `--model MODEL` to choose a model; by default it uses the same model configured for generation. The reviewer rejects missing or structurally invalid items before sending a request.

For a separate per-item check of assigned concept, Bloom level, and marks, run:

```sh
python3 -m qge.gemini_quality_review draft.json
```

The model returns `fits`, `concern`, or `uncertain` and a reason for each dimension. Concept is `uncertain` if no concept was assigned. The checks are advisory, may be incorrect or inconsistent, and do not alter readiness or approval. The command sends the source and items to Google and may incur charges.

## Evaluate overlap review

`evaluation/semantic_examples.json` contains two illustrative, hand-labelled cases: one overlapping question pair and one distinct pair. These are examples, not expert-validated pilot data. To score the advisory reviewer:

```sh
python3 -m qge.evaluate_review evaluation/semantic_examples.json
```

Each case sends a separate request to Gemini and may incur charges. Labels are not sent to the model. The report compares pairs of slot IDs and shows true positives, false positives, false negatives, precision and recall; undefined values are `null`. Failed reviews are counted separately and excluded from metrics. Coverage findings are displayed but not scored. Exit status 0 means all calls were scored, not that accuracy was acceptable; status 1 means at least one call failed, and status 2 means invalid input or configuration. Model results may vary between runs. A pilot needs a larger subject-specific set independently labelled by educators, including coverage labels and agreed thresholds.

## Repair one question

With `GEMINI_API_KEY` loaded, use explicit review feedback to create a separate revised draft:

```sh
python3 -m qge.repair draft.json s1 --feedback 'Revise the question to assess understanding.' > revised_draft.json
```

Choose a new output filename: shell redirection overwrites existing files. Only the selected item is regenerated. On successful structural validation its version increments and its approval metadata is removed; other items remain unchanged. On failure no new paper is emitted, and the input remains unchanged (shell redirection may still create an empty output file). Old model review reports are not copied: rerun semantic and quality reviews on the revised draft. A successful repair is not proof that the feedback was resolved, and teacher review remains necessary.

## Draft marking schemes

With `GEMINI_API_KEY` loaded, generate a separate draft marking scheme for every structurally valid question:

```sh
python3 -m qge.marking draft.json > marking.json
```

Use a new output filename. Each point has a positive mark allocation, and the engine verifies that the allocations sum exactly to the slot marks; MCQs receive one point. Every item must have a positive integer `version`. The output is advisory and must be checked by a teacher for correctness, fairness, coverage and partial-credit handling. Checks cannot prove those qualities. The request sends source text, questions and answers to Google and may incur charges. The generated file is not automatically attached to the paper or its approval. A version and SHA-256 binding are stored with each scheme; Python callers can use `marking_is_current(plan, items, slot_id, scheme)` to detect changes to the bound question, source or slot. The command does not automatically apply that check when opening a saved scheme.

## Recheck after repair

To repair a single question and then run both semantic and per-item quality reviews on the revised paper:

```sh
python3 -m qge.repair draft.json s1 --feedback 'Assess understanding rather than recall.' --recheck > revised_draft.json
```

This makes additional Gemini requests. It preserves the repaired draft if either advisory review fails, returns exit status 1, and marks the result `partial` or `blocked` rather than treating a missing review as clear. A `complete` review means both calls returned valid findings; it does not mean there are no concerns or that the paper is approved. Review findings do not change teacher approval. To retry both reviews on an existing draft without editing it, run `python3 -m qge.recheck revised_draft.json > recheck.json`. Use new output filenames to avoid overwriting existing work.

The report contains a `content_sha256` fingerprint tied to the plan and assessed question content, not a secure audit record. Python callers can recompute it with `qge.recheck.fingerprint_paper(plan, items)` to detect stale findings after edits; the CLI does not automatically validate an old report when opening it. Findings remain advisory and may change between runs.

## Recover missing questions

If paper generation returned a partial draft, retry only slots with no item:

```sh
python3 -m qge.recover partial_draft.json > recovered_draft.json
```

Use a new output filename; shell redirection can overwrite files, and an interrupted command can leave the output empty or incomplete. Each missing slot makes a Gemini request, plus up to one structural repair by default (`--max-repairs 0`, `1`, or `2`). Existing items and their recorded approvals are never changed, even if structurally invalid; use targeted repair for an existing question. Failed slots remain missing and are recorded under `recovery.failed`. The program recalculates structural review and removes attached advisory reviews when an item is recovered; regenerate or verify separately saved marking schemes and review reports against the new content. Exit status 0 means all structural checks and exact-duplicate checks passed, not that the paper is approved; 1 means incomplete or paper-level errors, and 2 means invalid input. Teacher review is still required.

## Local teacher portal

The early local portal lives in `sites/teacher-portal`. It currently uses four fixed question slots (two one-mark MCQs and two two-mark short answers); teachers can edit the source and slot concepts, generate one question at a time with Gemini, edit and record review, and download a JSON draft for `python3 -m qge`. Drafts live in browser memory and are lost on refresh or leaving the page unless downloaded. Use **Open draft** to reopen a JSON file downloaded from this portal, including partial drafts and recorded review metadata. Opening a draft replaces the current session after confirmation; it does not modify the original file. The importer accepts the portal’s fixed four-slot format only, and validates its structure before applying it. AI quality and overlap reviews, marking schemes, PDF ingestion and teacher audit history are not connected to this interface.

The portal uses a server-side `GEMINI_API_KEY` secret, stored locally in the ignored `sites/teacher-portal/.dev.vars` file. With dependencies installed, start the local preview from that directory with `npm run dev` and open the URL printed in the terminal. Local preview uses the Sites local sign-in flow; if prompted, follow the sign-in link. Text sent for generation goes to Google. A recorded review is a local manual record, not a secure audit trail or paper approval.
