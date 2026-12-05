# Question Generation Engine — POC

A Python proof of concept for source-backed assessment planning, generation and review. It includes structural validation, optional Gemini and OpenAI adapters, advisory model review, repair and evaluation. All drafts require teacher review; automated checks do not prove correctness.

## Run the local checks

Python 3.9 or later is required. No external packages or API calls are needed for the test suite.

```sh
python3 -m unittest discover -s tests -v
python3 -m qge examples/manual_poc.json
```

The example is intentionally unapproved and exits with status 1. Invalid input exits with status 2. A ready-for-review result is not final paper approval.

## Model usage and free mode

Model adapters send source content to third-party APIs and may incur charges, depending on the account and quota. Do not invoke them unless the provider's free allowance and data terms are verified. The project does not yet enforce a spending limit. Store API keys in environment variables, never in source control.

`python3 -m qge.gemini_generate --help` and `python3 -m qge.openai_generate --help` describe the single-slot interfaces. Other modules implement paper generation, review and repair; their outputs are advisory.

## Current boundaries

No automatic PDF ingestion from the portal, durable audit history or production authentication is included. The teacher portal and locally generated textbook outputs are not in this initial PR. Use only authorized source material and do not include student data in POC inputs. A real pilot needs subject-expert evaluation, data access controls and whole-paper approval.

## Supabase sources and embeddings

The POC database schema is recorded in `database/source_chunks_and_embeddings.sql`. It was applied to the POC project as migration `20261203092022`. It provides owner-scoped source documents, passages, 384-dimensional pgvector embeddings and an authenticated, RLS-protected cosine search function. It uses exact search. The Python source store accepts manually prepared passages, embeds them locally, and invokes atomic ingestion and authenticated search; automatic PDF parsing and portal integration remain outstanding.

`qge.embeddings.embed_texts` can encode passages and queries locally using `sentence-transformers/all-MiniLM-L6-v2`. The optional sentence-transformers dependency and model weights must be installed and cached separately; the function sets `local_files_only=True` and does not download them. Always use the same model version for indexing and querying. No real embeddings have been generated or uploaded yet. The test suite uses a fake local model and needs no extra dependency.

### Ingest and search from Python

`SourceStore` requires your Supabase project URL, a publishable key, and a signed-in user's access token. Keep credentials outside the repository; never use a service-role key or put a user token in source files. The caller is responsible for obtaining and refreshing the user session.

```python
import os
from qge.source_store import SourceStore

store = SourceStore(os.environ["SUPABASE_URL"], os.environ["SUPABASE_PUBLISHABLE_KEY"], os.environ["SUPABASE_USER_ACCESS_TOKEN"])
source_id = store.ingest(title="Example", parser_version="manual-v1", chunks=[
    {"content": "An authorized, checked passage.", "pdf_page": 1, "printed_page": "1"}
])
matches = store.search("What does the passage discuss?")
```

Each source is saved as a single atomic operation with at most 50 pre-checked passages. A source with the same owner, content/page hash and parser version cannot be inserted twice. The embedding model is local-only and must already be cached. The model identifier is stored, but model revision pinning and re-embedding on version changes are future work. Do not assume model names alone guarantee identical embeddings. Source text is transmitted to your Supabase project; only ingest material you are authorized to store.

## Local PDF, embeddings and portal handoff

This workflow uses a free local embedding model; it does not use a paid model. PDF extraction requires Poppler's `pdfinfo` and `pdftotext`. Python 3.11 and a local virtual environment are recommended:

```sh
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements-embedding.txt
.venv/bin/python -c 'from huggingface_hub import snapshot_download; snapshot_download(repo_id="sentence-transformers/all-MiniLM-L6-v2", local_dir=".models/all-MiniLM-L6-v2", allow_patterns=["*.json", "*.safetensors", "*.txt", "*.model", "*.md"])'
```

The download is a one-time free model download, not an inference API; subsequent inference runs locally with `local_files_only=True`. The model and environment directories are ignored by Git. For controlled reproducibility, pin a specific upstream model revision before production and re-index if it changes.

Extract a selected range from an authorized text-based PDF:

```sh
.venv/bin/python -m qge.pdf_extract /path/to/book.pdf --first-page 1 --last-page 3 > extracted-source.json
```

The JSON contains one passage per PDF page and requires teacher review. Check each passage against the original PDF, especially page mapping, equations, figures, tables and columns. Add a `printed_page` string if known. Scans, empty pages, pages longer than 10,000 characters, and ranges longer than 50 pages are rejected; OCR and automatic diagram handling are not implemented. Output redirection overwrites files; choose a new filename.

The teacher portal can open a `qge-source-v1` extraction or `qge-search-v1` search result JSON and select a passage. Selecting it replaces the source text and clears question approvals. The passage is imported locally in the browser; it is not automatically uploaded to Supabase. PDF page provenance is included in a newly downloaded draft, but reopening a draft currently restores only its source text.

To index teacher-checked passages and search them, obtain a Supabase authenticated user session and set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_USER_ACCESS_TOKEN` in your shell. Never use a service-role key or commit tokens. Then run:

```sh
.venv/bin/python -m qge.source_cli index extracted-source.json --reviewed
.venv/bin/python -m qge.source_cli search "your topic" > search-results.json
```

Supabase receives the passage text and locally computed vectors. The access token must be refreshed by the user when it expires. This CLI does not provide sign-in, PDF image OCR, or a direct hosted-portal connection to the local model. Search results and extracted pages should be independently checked by a teacher. Existing Gemini/OpenAI generation and review features may incur costs; do not use them when operating under a zero-spend requirement.


## Local teacher portal

The portal has a Supabase source-library panel that signs an existing user in with a passwordless email link and loads that user's indexed passages under row-level security. Configure `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in the ignored portal `.dev.vars` alongside the existing Gemini key; never use a service-role key. Start the portal on `http://localhost:3000/`, request an email sign-in link, and open it in the same browser. PDF extraction and embedding/indexing remain separate CLI steps. Drafts and review decisions remain in browser memory until downloaded. Gemini calls may incur charges depending on the provider account; verify free-tier and billing settings before using them. Browser sign-in and source selection still need an end-to-end check with a real session.
