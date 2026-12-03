# Teacher-led paper workflow

Enter a source and question counts, review each suggested slot (topics, source excerpt, marks, difficulty and cognitive level), then create and edit the draft. Editing invalidates prior approval. Source excerpts and structural checks do not establish subject accuracy; the teacher must review the final paper.

The portal can be used for manual drafting without a model. For Gemini suggestions and drafting, configure `GEMINI_API_KEY` and explicitly set `ENABLE_EXTERNAL_MODEL=true` in the server's private environment. Open the local portal at `http://localhost:3000` and use its preview sign-in. Source text is sent to Gemini; the Google project's billing tier and quota control charges. External model routes default to disabled. Drafts are saved in browser storage; download a copy for backup or transfer.

The optional Python bridge is for local preview and requires an installed Ollama model and `QGE_LOCAL_MODEL`; the portal currently uses Gemini rather than that bridge. Neither exact quotations nor structural checks prove generated content is correct. Browser, PDF and Supabase sign-in flows require independent end-to-end verification.
