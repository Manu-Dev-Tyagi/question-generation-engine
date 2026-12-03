"""Run fresh, advisory whole-paper reviews on an exact draft."""

import argparse
from copy import deepcopy
import hashlib
import json
import os
import sys
from pathlib import Path

from .core import ValidationError, review_paper
from .gemini_generate import gemini_json
from .gemini_quality_review import INSTRUCTIONS as QUALITY_INSTRUCTIONS, review_quality
from .gemini_review import INSTRUCTIONS as SEMANTIC_INSTRUCTIONS, review_semantics


def fingerprint_paper(plan, items):
    """Bind findings to the assessed content including item versions."""
    clean = {sid: {k: item[k] for k in ("question", "answer", "quote", "options", "version") if k in item}
             for sid, item in items.items()}
    encoded = json.dumps({"plan": plan, "items": clean}, sort_keys=True, ensure_ascii=False,
                         separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def recheck_paper(plan, items, semantic_reviewer, quality_reviewer):
    """Run both reviews independently; leave teacher decisions and input untouched."""
    deterministic = review_paper(plan, items)
    if deterministic["unexpected_item_ids"] or any(item["errors"] for item in deterministic["items"]):
        raise ValidationError("all planned items must pass structural checks before rechecking")
    digest = fingerprint_paper(plan, items)
    reviews = {}
    for name, func, reviewer in (("semantic", review_semantics, semantic_reviewer),
                                  ("quality", review_quality, quality_reviewer)):
        try:
            result = func(deepcopy(plan), deepcopy(items), reviewer)
            reviews[name] = {"status": "completed", "findings": result["findings"]}
        except Exception:
            reviews[name] = {"status": "failed", "error": "review failed or returned invalid findings"}
    return {"status": "complete" if all(r["status"] == "completed" for r in reviews.values()) else "partial",
            "content_sha256": digest, "teacher_review_required": True, "reviews": reviews}


def gemini_recheck(plan, items, *, api_key, model):
    return recheck_paper(plan, items,
                         lambda data: gemini_json(SEMANTIC_INSTRUCTIONS, data, api_key=api_key, model=model),
                         lambda data: gemini_json(QUALITY_INSTRUCTIONS, data, api_key=api_key, model=model))


def main():
    parser = argparse.ArgumentParser(description="Run fresh advisory checks on a draft paper.")
    parser.add_argument("input", type=Path)
    parser.add_argument("--model", default=os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite"))
    args = parser.parse_args()
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        print("Error: set GEMINI_API_KEY before rechecking.", file=sys.stderr)
        return 2
    try:
        data = json.loads(args.input.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValidationError("input must be an object")
        result = gemini_recheck(data.get("plan"), data.get("items"), api_key=key, model=args.model)
    except (OSError, UnicodeError, json.JSONDecodeError, ValidationError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 0 if result["status"] == "complete" else 1


if __name__ == "__main__":
    sys.exit(main())
