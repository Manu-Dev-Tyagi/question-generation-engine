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

No PDF ingestion, portal integration with Supabase, durable audit history or production authentication is included. The teacher portal and locally generated textbook outputs are not in this initial PR. Use only authorized source material and do not include student data in POC inputs. A real pilot needs subject-expert evaluation, data access controls and whole-paper approval.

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
