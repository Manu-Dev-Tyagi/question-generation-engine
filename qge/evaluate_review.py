"""Evaluate semantic-overlap findings against a small labelled case set."""

import argparse
from itertools import combinations
import json
import os
import sys
from pathlib import Path

from .core import ValidationError
from .gemini_generate import gemini_json
from .gemini_review import INSTRUCTIONS, review_semantics


def validate_cases(cases):
    if not isinstance(cases, list) or not cases:
        raise ValidationError("cases must be a non-empty list")
    seen = set()
    for case in cases:
        if not isinstance(case, dict) or not isinstance(case.get("id"), str) or not case["id"].strip() or case["id"] in seen:
            raise ValidationError("each case needs a unique non-empty id")
        seen.add(case["id"])
        plan, items = case.get("plan"), case.get("items")
        review_semantics(plan, items, lambda _: {"overlaps": [], "uncovered_concepts": [], "notes": []})
        pairs = case.get("expected_overlap_pairs")
        if not isinstance(pairs, list):
            raise ValidationError("expected_overlap_pairs must be a list")
        normalized = set()
        for pair in pairs:
            if (not isinstance(pair, list) or len(pair) != 2 or
                    any(not isinstance(sid, str) or sid not in items for sid in pair) or pair[0] == pair[1]):
                raise ValidationError("overlap labels must contain two distinct known slot IDs")
            normalized.add(tuple(sorted(pair)))
        if len(normalized) != len(pairs):
            raise ValidationError("duplicate overlap label")


def evaluate(cases, reviewer):
    """Score slot pairs only; failed calls are reported separately, not as misses."""
    validate_cases(cases)
    rows = []
    tp = fp = fn = 0
    for case in cases:
        expected = {tuple(sorted(pair)) for pair in case["expected_overlap_pairs"]}
        try:
            result = review_semantics(case["plan"], case["items"], reviewer)
        except Exception:
            rows.append({"id": case["id"], "status": "failed"})
            continue
        predicted = {tuple(sorted(pair)) for group in result["findings"]["overlaps"]
                     for pair in combinations(group["slot_ids"], 2)}
        found, extra, missed = expected & predicted, predicted - expected, expected - predicted
        tp += len(found)
        fp += len(extra)
        fn += len(missed)
        rows.append({"id": case["id"], "status": "scored", "matched": sorted(map(list, found)),
                     "false_positives": sorted(map(list, extra)), "missed": sorted(map(list, missed)),
                     "coverage_findings_unscored": result["findings"]["uncovered_concepts"]})
    return {"cases": rows, "scored_cases": sum(row["status"] == "scored" for row in rows),
            "failed_cases": sum(row["status"] == "failed" for row in rows),
            "overlap_pair_metrics": {"true_positives": tp, "false_positives": fp, "false_negatives": fn,
                                     "precision": tp / (tp + fp) if tp + fp else None,
                                     "recall": tp / (tp + fn) if tp + fn else None}}


def main():
    parser = argparse.ArgumentParser(description="Evaluate advisory semantic overlap review.")
    parser.add_argument("input", type=Path)
    parser.add_argument("--model", default=os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite"))
    args = parser.parse_args()
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        print("Error: set GEMINI_API_KEY before evaluation.", file=sys.stderr)
        return 2
    try:
        data = json.loads(args.input.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValidationError("input must be an object")
        result = evaluate(data.get("cases"), lambda content: gemini_json(
            INSTRUCTIONS, content, api_key=key, model=args.model))
    except (OSError, UnicodeError, json.JSONDecodeError, ValidationError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 1 if result["failed_cases"] else 0


if __name__ == "__main__":
    sys.exit(main())
