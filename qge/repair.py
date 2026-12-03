"""Targeted, explicit regeneration of a single draft item."""

import argparse
from copy import deepcopy
import json
import os
import sys
from pathlib import Path

from .core import ValidationError, review_paper
from .gemini_generate import gemini_generator
from .generation import generate_slot


def repair_item(paper, slot_id, feedback, generator, max_repairs=1):
    """Return a new paper only after a successful structural check.

    Existing review findings are not carried forward because they describe an
    earlier paper. A failed repair returns no replacement; the caller retains
    its original file and can retry.
    """
    if not isinstance(paper, dict):
        raise ValidationError("paper must be an object")
    plan, items = paper.get("plan"), paper.get("items")
    review_paper(plan, items)
    if not isinstance(slot_id, str) or slot_id not in items or not isinstance(items[slot_id], dict):
        raise ValidationError("slot must have an existing item")
    if not feedback or not isinstance(feedback, (list, tuple)) or any(not isinstance(x, str) or not x.strip() for x in feedback):
        raise ValidationError("provide at least one non-empty repair instruction")
    prior = items[slot_id]
    version = prior.get("version", 1)
    if type(version) is not int or version < 1:
        raise ValidationError("existing item version must be a positive integer")
    result = generate_slot(plan, slot_id, generator, max_repairs=max_repairs,
                           initial_feedback=feedback,
                           previous_item={key: deepcopy(prior[key]) for key in ("question", "answer", "quote", "options") if key in prior})
    if result.status != "code_checked":
        return {"status": "unverified", "errors": result.errors, "attempts": result.attempts, "paper": None}
    replacement = result.item
    replacement["version"] = version + 1
    new_paper = {"plan": deepcopy(plan), "items": deepcopy(items)}
    new_paper["items"][slot_id] = replacement
    new_paper["review"] = review_paper(plan, new_paper["items"])
    return {"status": "code_checked", "errors": [], "attempts": result.attempts, "paper": new_paper}


def main():
    parser = argparse.ArgumentParser(description="Regenerate one question; write a new draft to stdout.")
    parser.add_argument("input", type=Path)
    parser.add_argument("slot_id")
    parser.add_argument("--feedback", action="append", required=True, help="Repair instruction; repeat as needed")
    parser.add_argument("--model", default=os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite"))
    parser.add_argument("--recheck", action="store_true", help="Run fresh semantic and quality reviews after repair")
    args = parser.parse_args()
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        print("Error: set GEMINI_API_KEY before repairing.", file=sys.stderr)
        return 2
    try:
        data = json.loads(args.input.read_text(encoding="utf-8"))
        result = repair_item(data, args.slot_id, args.feedback,
                             lambda request: gemini_generator(request, api_key=key, model=args.model))
    except (OSError, UnicodeError, json.JSONDecodeError, ValidationError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    if result["paper"] is None:
        print("Error: repair failed structural checks or provider request; original draft remains unchanged.", file=sys.stderr)
        return 1
    output = result["paper"]
    if args.recheck:
        from .recheck import gemini_recheck
        try:
            output["advisory_reviews"] = gemini_recheck(output["plan"], output["items"], api_key=key, model=args.model)
        except ValidationError:
            output["advisory_reviews"] = {"status": "blocked", "teacher_review_required": True,
                                           "error": "paper is incomplete or structurally invalid"}
    print(json.dumps(output, indent=2, ensure_ascii=False))
    return 1 if args.recheck and output["advisory_reviews"]["status"] != "complete" else 0


if __name__ == "__main__":
    sys.exit(main())
