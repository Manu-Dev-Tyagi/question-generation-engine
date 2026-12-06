# MCP source library and retrieval plan

Goal: let teachers add material through their assistant, retrieve the right passages when preparing a paper, and inspect the provenance and support for each question. Chat output and saved paper state must remain visibly distinct.

## User journey

1. A teacher supplies text, a file, or an accessible document reference. The assistant identifies the content actually extracted and its origin; links alone are not document text. A host that cannot pass the file provides a text or portal fallback. Never silently label host-generated summaries as textbook excerpts.
2. The teacher adds extracted text to an owner-scoped library with a title, declared provenance and available page information. Display processing progress, duplicate and failure states. Keep the original passages as well as any search vectors.
3. For each question topic, search within the explicitly selected documents, combining multilingual semantic retrieval with exact/lexical matches where implemented. Return bounded passage text, document and page references, plus an honest indication of indexing status. Missing material remains missing; do not use other books silently.
4. The host prepares a plan using retrieved passages and saves it as a draft. If there is not enough relevant material, request or identify the missing material rather than inventing a citation. Show which sources were selected.
5. Questions generated in chat must be proposed and accepted into the saved paper. Server-side checks and human review still apply. A source citation does not establish that every claim is supported.

## Engineering sequence and gates

- **Library and security:** reuse existing owner-scoped source, chunk and 384-dimensional vector tables; verify real RLS isolation and per-document filtering. Bound document size and chunk count, distinguish retries from new documents, and make deletion explicit. Preserve versions, source provenance and page metadata; do not log full private text or credentials.
- **Embedding runtime:** use an open-source multilingual model suitable for Hindi and English, with model ID and dimensionality recorded. Queries must use the same model as indexed chunks; existing English-model vectors require separate filtering or re-indexing. Verify model startup, memory, execution time and deployment packaging on the intended free infrastructure. If unavailable, report indexing unavailable rather than fake semantic results. A model can be free while hosting compute and quotas remain limited.
- **MCP tools:** authenticated operations to ingest supplied text, inspect/list source status, and search a bounded list of selected document IDs. A separate source-backed paper operation attaches actual returned passage text to the draft and retains provenance; arbitrary remote URL fetching is a separate feature requiring SSRF, redirect, content-type, size and timeout protections. Respect existing 20-question and combined 20,000-character draft limits until they are redesigned.
- **PDF and web:** distinguish host-extracted text from direct server file processing. Existing Python PDF extraction is local and requires external tools; image-only scans need OCR. Do not claim deployed PDF or URL ingestion until real files and the target runtime have been tested. Public access does not by itself establish permission to reproduce or retain material.
- **Paper editing:** fix masked provider and validation errors, surface recovery, and implement an explicit reviewed transfer of chat-generated questions to the saved paper. Ensure accepted revisions only change the intended question; teacher approval never comes from the model.
- **Evaluation:** measure retrieval using teacher-reviewed Hindi and English queries with exact chapter/page expectations, adversarial similar chapters, and insufficient-source cases. Test owner isolation using at least two real test users, duplicates and interrupted indexing, stale revisions, quota errors, no-model fallback, and host compatibility. Verify full save/reopen and generation flow in the actual deployed ChatGPT and Claude clients separately.

## Initial scope and limits

Prioritize text passed through MCP and selected-source search. A working local embedding path or an injectable adapter alone is not a production embedding deployment. Do not claim full PDF/OCR, automatic crawling, whole-book processing, multilingual retrieval quality, free unlimited use or production completeness without direct evidence. Provide a text-only or explicit unavailable state where the runtime is missing.
