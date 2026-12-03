"""Run a local POC review: python -m qge path/to/input.json."""

import argparse
import json
import sys
from pathlib import Path

from .core import ValidationError, review_paper


def main():
    parser = argparse.ArgumentParser(description="Check a POC paper for structural and review readiness.")
    parser.add_argument("input", type=Path, help="JSON file containing plan and items")
    args = parser.parse_args()
    try:
        data = json.loads(args.input.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValidationError("input must be an object")
        result = review_paper(data.get("plan"), data.get("items"))
    except (OSError, UnicodeError, json.JSONDecodeError, ValidationError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2))
    return 0 if result["ready_for_paper_review"] else 1


if __name__ == "__main__":
    sys.exit(main())
