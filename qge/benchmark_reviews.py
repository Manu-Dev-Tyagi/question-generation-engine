"""Summarize teacher-entered evaluation labels without inventing grades."""

import argparse
import json
import sys
from pathlib import Path

CRITERIA = ("correctness", "source_support", "topic_coverage", "skill_fit", "marking")
VERDICTS = ("pass", "fail", "uncertain")


def summarize_reviews(data):
    if not isinstance(data, dict) or not isinstance(data.get("cases"), list):
        raise ValueError("benchmark must contain a cases list")
    cases = data["cases"]
    if len(cases) > 1000:
        raise ValueError("benchmark contains too many cases")
    counts = {criterion: {value: 0 for value in VERDICTS} | {"pending": 0} for criterion in CRITERIA}
    ids = set()
    for case in cases:
        if not isinstance(case, dict) or not isinstance(case.get("id"), str) or not case["id"].strip() or case["id"] in ids:
            raise ValueError("each case needs a unique id")
        ids.add(case["id"])
        review = case.get("review")
        if review is None:
            for criterion in CRITERIA:
                counts[criterion]["pending"] += 1
            continue
        if not isinstance(review, dict) or not isinstance(review.get("reviewer"), str) or not review["reviewer"].strip():
            raise ValueError(f"{case['id']}: a human reviewer is required")
        ratings = review.get("ratings")
        if not isinstance(ratings, dict) or set(ratings) != set(CRITERIA):
            raise ValueError(f"{case['id']}: ratings must include every criterion")
        for criterion in CRITERIA:
            verdict = ratings[criterion]
            if verdict is None:
                counts[criterion]["pending"] += 1
            elif verdict in VERDICTS:
                counts[criterion][verdict] += 1
            else:
                raise ValueError(f"{case['id']}: invalid rating")
    return {"cases": len(cases), "counts": counts,
            "note": "Counts describe supplied teacher reviews only; pending and uncertain are not passes."}


def main(argv=None):
    parser = argparse.ArgumentParser(description="Summarize teacher review labels for a held-out test set.")
    parser.add_argument("benchmark", type=Path)
    args = parser.parse_args(argv)
    try:
        if args.benchmark.stat().st_size > 2_000_000:
            raise ValueError("benchmark file too large")
        summary = summarize_reviews(json.loads(args.benchmark.read_text(encoding="utf-8")))
    except (OSError, UnicodeError, json.JSONDecodeError, ValueError) as error:
        print(f"Cannot summarize reviews: {error}", file=sys.stderr)
        return 2
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
