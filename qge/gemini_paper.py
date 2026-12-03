"""Generate a complete draft paper from a JSON plan using Gemini."""

import argparse
import json
import os
import sys
from pathlib import Path

from .core import ValidationError
from .gemini_generate import gemini_generator
from .generation import generate_paper


def main():
    parser = argparse.ArgumentParser(description="Generate a draft paper with Gemini.")
    parser.add_argument("input", type=Path, help="JSON file containing a plan")
    parser.add_argument("--model", default=os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite"))
    parser.add_argument("--max-repairs", type=int, default=1, choices=range(3))
    args = parser.parse_args()
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        print("Error: set GEMINI_API_KEY before generating a paper.", file=sys.stderr)
        return 2
    try:
        data = json.loads(args.input.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValidationError("input must be an object")
        draft = generate_paper(data.get("plan"),
                               lambda request: gemini_generator(request, api_key=key, model=args.model),
                               max_repairs=args.max_repairs)
    except (OSError, UnicodeError, json.JSONDecodeError, ValidationError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(draft, indent=2, ensure_ascii=False))
    return 0 if all(x["status"] == "code_checked" for x in draft["generation"].values()) and not draft["review"]["paper_errors"] else 1


if __name__ == "__main__":
    sys.exit(main())
