# Teacher-led paper workflow

Enter a source and question counts, review each suggested slot (topics, source excerpt, marks, difficulty and cognitive level), then create and edit the draft. Editing invalidates prior approval. Source excerpts and structural checks do not establish subject accuracy; the teacher must review the final paper.

The portal supports MCQ, short answer, long answer, very short answer, assertion–reason, case-based, numerical, matching, and fill-in-the-blank formats. Skill and style are independent choices; subject, class and board are optional context. Teachers can add and select distinct source passages per question. Evidence names the source containing each quoted excerpt. AI feedback is advisory and never records approval. A few synthetic illustrations guide format; they are not a teacher-reviewed example bank.

New AI-generated items include exact excerpts for each assigned topic and a mark-by-mark scheme. Exact quotation proves provenance only, and a matching mark total does not prove the scheme or answer is correct. Older quote-only drafts remain importable. Similar-question warnings are advisory.

The synthetic cross-subject cases and review checklist are in `evaluation/question_design_cases.json` and `evaluation/QUESTION_QUALITY_PLAN.md`. They are smoke tests, not a teacher-reviewed benchmark. `evaluation/smoke_results_2026-12-04.json` records a live nine-format run and preliminary quality concerns.

Compare downloaded paper JSON files locally in the portal or with `python3 -m qge.compare_papers paper1.json paper2.json`. Similarity signals are advisory and can miss paraphrases. `evaluation/teacher_review_template.json` contains unreviewed cases; `python3 -m qge.benchmark_reviews evaluation/teacher_review_template.json` reports pending reviews separately from passes. Teachers must provide the review labels before quality rates can be inferred.

The portal can be used for manual drafting without a model. For Gemini suggestions and drafting, configure `GEMINI_API_KEY` and explicitly set `ENABLE_EXTERNAL_MODEL=true` in the server's private environment. Open the local portal at `http://localhost:3000` and sign in with your account email and password. Users of the earlier email-link login can set a password using “Forgot password”. The server verifies the Supabase access token on protected requests; the source library uses the same account. Source text is sent to Gemini; the Google project's billing tier and quota control charges. External model routes default to disabled. Drafts are saved in browser storage per account; download a copy for backup or transfer.

The optional Python bridge is for local preview and requires an installed Ollama model and `QGE_LOCAL_MODEL`; the portal currently uses Gemini rather than that bridge. Neither exact quotations nor structural checks prove generated content is correct. Browser, PDF and the successful password sign-in journey require independent end-to-end verification.
