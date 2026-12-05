"""Compare downloaded paper drafts for advisory repetition signals."""

import argparse
import json
import sys
from pathlib import Path

from .paper_quality import repetition_findings

MAX_FILE_BYTES = 1_000_000
MAX_PAPERS = 10


def paper_records(data, paper_id):
    if not isinstance(data, dict) or not isinstance(data.get("plan"), dict):
        raise ValueError(f"{paper_id}: missing plan")
    slots, items = data["plan"].get("slots"), data.get("items")
    if not isinstance(slots, list) or not isinstance(items, dict):
        raise ValueError(f"{paper_id}: missing slots or items")
    records = []
    seen = set()
    for slot in slots:
        if not isinstance(slot, dict) or not isinstance(slot.get("id"), str) or not slot["id"].strip():
            raise ValueError(f"{paper_id}: invalid question slot")
        sid = slot["id"]
        if sid in seen:
            raise ValueError(f"{paper_id}: duplicate question id")
        seen.add(sid)
        item = items.get(sid)
        if item is None:
            continue  # An incomplete draft is not a question to compare.
        if not isinstance(item, dict):
            raise ValueError(f"{paper_id}: invalid question draft")
        question = item.get("question")
        if not isinstance(question, str) or not question.strip():
            continue
        records.append({"paper_id": paper_id, "slot": slot, "item": item})
    return records


def compare_paths(paths):
    if not 2 <= len(paths) <= MAX_PAPERS:
        raise ValueError(f"choose between 2 and {MAX_PAPERS} paper files")
    records = []
    paper_ids = []
    for index, path in enumerate(paths, 1):
        path = Path(path)
        # Labels remain unique even when files have the same basename.
        label = f"paper-{index}: {path.name}"
        if path.stat().st_size > MAX_FILE_BYTES:
            raise ValueError(f"{label}: file is too large")
        data = json.loads(path.read_text(encoding="utf-8"))
        records.extend(paper_records(data, label))
        paper_ids.append(label)
    findings = repetition_findings(records)
    cross_paper = [item for item in findings
                   if item["questions"][0]["paper_id"] != item["questions"][1]["paper_id"]]
    return {"papers": paper_ids, "compared_questions": len(records),
            "findings": cross_paper, "status": "advisory",
            "note": "Signals can be false positives or miss paraphrases; teacher review is required."}


def main(argv=None):
    parser = argparse.ArgumentParser(description="Compare saved paper JSON files for possible repetition.")
    parser.add_argument("papers", nargs="+", type=Path)
    args = parser.parse_args(argv)
    try:
        report = compare_paths(args.papers)
    except (OSError, UnicodeError, json.JSONDecodeError, ValueError) as error:
        print(f"Cannot compare papers: {error}", file=sys.stderr)
        return 2
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
