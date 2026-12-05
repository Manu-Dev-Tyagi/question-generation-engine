"""Index reviewed PDF passages and search them with a local embedding model."""

import argparse
import json
import os
import sys
from pathlib import Path

from .source_store import SourceStore, SourceStoreError


def main():
    parser = argparse.ArgumentParser(description="Index or search source passages using Supabase and local embeddings.")
    commands = parser.add_subparsers(dest="command", required=True)
    index = commands.add_parser("index", help="Index a reviewed qge-source-v1 JSON file")
    index.add_argument("input", type=Path)
    index.add_argument("--reviewed", action="store_true", help="Confirm that every passage was checked against its PDF")
    search = commands.add_parser("search", help="Search passages owned by the signed-in user")
    search.add_argument("query")
    search.add_argument("--limit", type=int, default=5)
    args = parser.parse_args()
    try:
        if args.command == "index":
            if not args.reviewed:
                raise ValueError("Check the extracted pages against the PDF, then pass --reviewed.")
            data = json.loads(args.input.read_text(encoding="utf-8"))
            if not isinstance(data, dict) or data.get("format") != "qge-source-v1":
                raise ValueError("Expected a qge-source-v1 JSON file.")
        store = SourceStore(os.environ.get("SUPABASE_URL", ""), os.environ.get("SUPABASE_PUBLISHABLE_KEY", ""), os.environ.get("SUPABASE_USER_ACCESS_TOKEN", ""))
        if args.command == "index":
            source_id = store.ingest(title=data.get("title"), parser_version=data.get("parser_version"), chunks=data.get("chunks"))
            output = {"source_id": source_id, "status": "indexed"}
        else:
            matches = store.search(args.query, limit=args.limit)
            output = {"format": "qge-search-v1", "review_required": True, "matches": matches}
        print(json.dumps(output, ensure_ascii=False, indent=2))
        return 0
    except (OSError, ValueError, RuntimeError, SourceStoreError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
