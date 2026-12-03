"""Recover missing questions from a partially generated draft."""

import argparse
from copy import deepcopy
from dataclasses import asdict
import json
import os
import sys
from pathlib import Path

from .core import ValidationError, review_paper
from .gemini_generate import gemini_generator
from .generation import generate_slot


def recover_missing(paper, generator, max_repairs=1):
    """Generate only missing slots, preserving all existing items and approvals.

    Failed attempts do not insert malformed content. Paper-level advisory reviews
    are dropped only when the paper changes. This function does not write files.
    """
    if not isinstance(paper, dict):
        raise ValidationError("paper must be an object")
    plan, items = paper.get("plan"), paper.get("items")
    old_review = review_paper(plan, items)
    if old_review["unexpected_item_ids"]:
        raise ValidationError("items contain unknown slot ids")
    if not callable(generator):
        raise ValidationError("generator must be callable")
    if type(max_repairs) is not int or not 0 <= max_repairs <= 2:
        raise ValidationError("max_repairs must be an integer between 0 and 2")
    generation = paper.get("generation", {})
    if not isinstance(generation, dict):
        raise ValidationError("generation must be an object when supplied")
    result = deepcopy(paper)
    result["generation"] = deepcopy(generation)
    attempted, recovered, failed = [], [], []
    for slot in plan["slots"]:
        sid = slot["id"]
        if sid in items:
            continue
        attempted.append(sid)
        generated = generate_slot(plan, sid, generator, max_repairs=max_repairs)
        details = asdict(generated)
        details.pop("item")
        result["generation"][sid] = details
        if generated.status == "code_checked":
            result["items"][sid] = generated.item
            recovered.append(sid)
        else:
            failed.append(sid)
    if recovered:
        # These are known reports attached by the recheck workflow. Other files
        # remain separate and should be checked for staleness by their hashes.
        result.pop("advisory_reviews", None)
    result["review"] = review_paper(plan, result["items"])
    result["recovery"] = {"attempted": attempted, "recovered": recovered, "failed": failed,
                          "existing_items_unchanged": True}
    return result


def main():
    parser = argparse.ArgumentParser(description="Generate missing slots in a partial paper.")
    parser.add_argument("input", type=Path)
    parser.add_argument("--model", default=os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite"))
    parser.add_argument("--max-repairs", type=int, default=1, choices=range(3))
    args = parser.parse_args()
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        print("Error: set GEMINI_API_KEY before recovering.", file=sys.stderr)
        return 2
    try:
        paper = json.loads(args.input.read_text(encoding="utf-8"))
        result = recover_missing(paper, lambda request: gemini_generator(request, api_key=key, model=args.model),
                                 max_repairs=args.max_repairs)
    except (OSError, UnicodeError, json.JSONDecodeError, ValidationError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2, ensure_ascii=False))
    incomplete = any(item["errors"] for item in result["review"]["items"])
    return 1 if incomplete or result["review"]["paper_errors"] else 0


if __name__ == "__main__":
    sys.exit(main())
