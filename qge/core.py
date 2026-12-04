"""Deterministic planning and review rules for the manual POC.

Content quality remains the responsibility of a subject expert. These checks do
not claim that an answer is correct or that a quotation supports a question.
"""

from collections import Counter
from decimal import Decimal, InvalidOperation, ROUND_FLOOR
import unicodedata
import re

BLOOM_LEVELS = ("remember", "understand", "apply", "analyze", "evaluate")
QUESTION_TYPES = ("mcq", "short_answer")
QUESTION_FORMATS = ("mcq", "short_answer", "long_answer", "very_short_answer",
                    "assertion_reason", "case_based", "numerical", "matching", "fill_blank")
QUESTION_SKILLS = ("recall", "explain", "apply", "compare", "calculate", "infer", "argue", "interpret", "prove")
QUESTION_STYLES = ("direct", "scenario", "data", "source", "real_world", "multi_step")


def validate_question_design(design, label="question"):
    """Validate optional teacher-chosen dimensions without inferring semantic quality."""
    kind = design.get("type")
    if "format" in design:
        question_format = design["format"]
        if question_format not in QUESTION_FORMATS:
            raise ValidationError(f"{label}: unsupported question format")
        expected_type = "mcq" if question_format in ("mcq", "assertion_reason") else "short_answer"
        if kind != expected_type:
            raise ValidationError(f"{label}: question format is incompatible with its type")
    for field, choices in (("skill", QUESTION_SKILLS), ("style", QUESTION_STYLES)):
        if field in design and design[field] not in choices:
            raise ValidationError(f"{label}: unsupported question {field}")


class ValidationError(ValueError):
    """The supplied POC data cannot be processed safely."""


def as_decimal(value, label):
    if isinstance(value, bool):
        raise ValidationError(f"{label} must be a finite number")
    try:
        result = Decimal(str(value))
    except (InvalidOperation, ValueError):
        raise ValidationError(f"{label} must be a finite number") from None
    if not result.is_finite():
        raise ValidationError(f"{label} must be a finite number")
    return result


def allocate_bloom(count, weights):
    """Allocate integer quotas by largest remainder, using a stable tie order."""
    if isinstance(count, bool) or not isinstance(count, int) or count < 1:
        raise ValidationError("question count must be a positive integer")
    if not isinstance(weights, dict) or set(weights) != set(BLOOM_LEVELS):
        raise ValidationError("weights must include exactly the supported Bloom levels")
    values = {level: as_decimal(weights[level], level) for level in BLOOM_LEVELS}
    if any(value < 0 or value > 1 for value in values.values()):
        raise ValidationError("Bloom weights must be between 0 and 1")
    if sum(values.values()) != Decimal("1"):
        raise ValidationError("Bloom weights must sum to exactly 1")
    exact = {level: count * values[level] for level in BLOOM_LEVELS}
    quotas = {level: int(exact[level].to_integral_value(rounding=ROUND_FLOOR)) for level in BLOOM_LEVELS}
    remainder = count - sum(quotas.values())
    ranked = sorted(BLOOM_LEVELS, key=lambda level: -(exact[level] - quotas[level]))
    for level in ranked[:remainder]:
        quotas[level] += 1
    return quotas


def validate_plan(plan):
    """Validate source-backed slots and return the structural summary."""
    if not isinstance(plan, dict):
        raise ValidationError("plan must be an object")
    sources = plan.get("sources")
    slots = plan.get("slots")
    if not isinstance(sources, list) or not sources or not isinstance(slots, list) or not slots:
        raise ValidationError("sources and slots must be non-empty lists")
    source_map = {}
    for source in sources:
        if not isinstance(source, dict) or not isinstance(source.get("id"), str) or not source["id"].strip():
            raise ValidationError("each source needs a non-empty id")
        if source["id"] in source_map:
            raise ValidationError(f"duplicate source id: {source['id']}")
        if not isinstance(source.get("text"), str) or not source["text"].strip():
            raise ValidationError(f"source {source['id']} needs text")
        source_map[source["id"]] = source
    seen = set()
    concepts = set()
    total = Decimal("0")
    counts = Counter()
    for slot in slots:
        if not isinstance(slot, dict) or not isinstance(slot.get("id"), str) or not slot["id"].strip():
            raise ValidationError("each slot needs a non-empty id")
        sid = slot["id"]
        if sid in seen:
            raise ValidationError(f"duplicate slot id: {sid}")
        seen.add(sid)
        if slot.get("type") not in QUESTION_TYPES or slot.get("bloom") not in BLOOM_LEVELS:
            raise ValidationError(f"{sid}: unsupported question type or Bloom level")
        validate_question_design(slot, sid)
        if not isinstance(slot.get("source_id"), str) or slot["source_id"] not in source_map:
            raise ValidationError(f"{sid}: unknown source")
        if "concept" in slot:
            concept = slot["concept"]
            if not isinstance(concept, str) or not concept.strip():
                raise ValidationError(f"{sid}: concept must be a non-empty string")
            normalized = " ".join(unicodedata.normalize("NFKC", concept).casefold().split())
            if normalized in concepts:
                raise ValidationError(f"{sid}: duplicate assigned concept")
            concepts.add(normalized)
        if "topics" in slot:
            topics = slot["topics"]
            if not isinstance(topics, list) or not topics or len(topics) > 5:
                raise ValidationError(f"{sid}: choose between 1 and 5 topics")
            if any(not isinstance(topic, str) or not topic.strip() or len(topic) > 200 for topic in topics):
                raise ValidationError(f"{sid}: topics must be non-empty strings of at most 200 characters")
            normalized_topics = [" ".join(unicodedata.normalize("NFKC", topic).casefold().split())
                                 for topic in topics]
            if len(set(normalized_topics)) != len(normalized_topics):
                raise ValidationError(f"{sid}: duplicate topic within slot")
        if "difficulty" in slot and slot["difficulty"] not in ("easy", "medium", "hard"):
            raise ValidationError(f"{sid}: unsupported difficulty")
        if "require_evidence_and_marking" in slot and not isinstance(slot["require_evidence_and_marking"], bool):
            raise ValidationError(f"{sid}: require_evidence_and_marking must be boolean")
        marks = as_decimal(slot.get("marks"), f"{sid} marks")
        if marks <= 0:
            raise ValidationError(f"{sid}: marks must be positive")
        total += marks
        counts[slot["bloom"]] += 1
    requested = as_decimal(plan.get("total_marks"), "total marks")
    if requested != total:
        raise ValidationError(f"marks mismatch: expected {requested}, slots total {total}")
    expected = allocate_bloom(len(slots), plan.get("bloom_weights"))
    if any(counts[level] != expected[level] for level in BLOOM_LEVELS):
        raise ValidationError(f"Bloom quotas mismatch: expected {expected}, got {dict(counts)}")
    return {"slot_count": len(slots), "total_marks": str(total), "bloom_quotas": expected}


def check_item(slot, source, item):
    """Return structural findings only; semantic review is always required."""
    errors = []
    if not isinstance(item, dict):
        return ["item must be an object"]
    for field in ("question", "answer", "quote"):
        if not isinstance(item.get(field), str) or not item[field].strip():
            errors.append(f"{field} is required")
    quote = item.get("quote")
    if isinstance(quote, str) and quote.strip() and quote not in source["text"]:
        errors.append("quote does not occur in assigned source")
    required = slot.get("require_evidence_and_marking") is True
    evidence = item.get("evidence")
    if required or evidence is not None:
        if not isinstance(evidence, list) or not 1 <= len(evidence) <= 20:
            errors.append("evidence must contain between 1 and 20 source passages")
        else:
            normalize = lambda value: " ".join(unicodedata.normalize("NFKC", value).casefold().split())
            topics = {normalize(topic) for topic in slot.get("topics", [])}
            covered, seen_evidence = set(), set()
            for span in evidence:
                if not isinstance(span, dict) or not isinstance(span.get("topic"), str) or not span["topic"].strip() or not isinstance(span.get("quote"), str) or not span["quote"].strip():
                    errors.append("each evidence passage requires a topic and quote")
                    continue
                topic, text = normalize(span["topic"]), span["quote"]
                if len(span["topic"]) > 200 or len(text) > 1500 or (topics and topic not in topics):
                    errors.append("evidence topic must match an assigned topic")
                elif topics:
                    covered.add(topic)
                if text not in source["text"]:
                    errors.append("evidence quote does not occur in assigned source")
                if (topic, text) in seen_evidence:
                    errors.append("duplicate evidence passage")
                seen_evidence.add((topic, text))
            if topics - covered:
                errors.append("evidence must cover every assigned topic")
            if not isinstance(evidence[0], dict) or evidence[0].get("quote") != quote:
                errors.append("quote must match the first evidence passage")
    points = item.get("marking_points")
    if required or points is not None:
        if not isinstance(points, list) or not 1 <= len(points) <= 50:
            errors.append("marking_points must contain between 1 and 50 marking criteria")
        else:
            total = Decimal("0")
            seen_criteria = set()
            for point in points:
                if not isinstance(point, dict) or not isinstance(point.get("criterion"), str) or not point["criterion"].strip() or len(point["criterion"]) > 1000:
                    errors.append("each marking point needs a criterion")
                    continue
                criterion = " ".join(unicodedata.normalize("NFKC", point["criterion"]).casefold().split())
                if criterion in seen_criteria:
                    errors.append("duplicate marking criterion")
                seen_criteria.add(criterion)
                try:
                    raw_marks = point.get("marks")
                    if not isinstance(raw_marks, (str, int, float, Decimal)) or len(str(raw_marks)) > 32:
                        raise ValidationError("invalid marking point marks")
                    marks = as_decimal(raw_marks, "marking point marks")
                    if marks <= 0 or marks.normalize().as_tuple().exponent < -6:
                        raise ValidationError("marking point marks must be positive")
                    total += marks
                except ValidationError:
                    errors.append("marking point marks must be positive finite numbers")
            try:
                if total != as_decimal(slot.get("marks"), "slot marks"):
                    errors.append("marking point marks must sum to assigned marks")
            except ValidationError:
                errors.append("slot marks are invalid")
    question = item.get("question")
    if isinstance(question, str):
        question_format = slot.get("format", slot.get("type"))
        if question_format == "assertion_reason" and not all(
                re.search(r"\b" + label + r"\b", question, re.IGNORECASE)
                for label in ("assertion", "reason")):
            errors.append("assertion-reason requires a labelled assertion and reason")
        if question_format == "matching" and not all(
                re.search(r"\bcolumn\s+" + label + r"\b", question, re.IGNORECASE)
                for label in ("a", "b")):
            errors.append("matching requires Column A and Column B")
        if question_format == "fill_blank" and not re.search(r"_{2,}|\[blank\]|\(blank\)|\.{3,}|…", question, re.IGNORECASE):
            errors.append("fill-in-the-blank requires a visible blank")
    if slot["type"] == "mcq":
        options = item.get("options")
        if not isinstance(options, list) or len(options) != 4 or any(not isinstance(option, str) or not option.strip() for option in options):
            errors.append("MCQ requires four non-empty options")
        elif len({option.strip().casefold() for option in options}) != 4:
            errors.append("MCQ options must be distinct")
        else:
            if item.get("answer") not in options:
                errors.append("MCQ answer must match an option")
            for option in options:
                normalized = re.sub(r"[^a-z0-9\s]", "", unicodedata.normalize("NFKC", option).casefold())
                if " ".join(normalized.split()) in ("all of the above", "all of above", "none of the above", "none of above"):
                    errors.append("MCQ options must not use all or none of the above")
                    break
    return errors


def review_paper(plan, items):
    """Check coverage and require explicit review of the current item version."""
    summary = validate_plan(plan)
    if not isinstance(items, dict):
        raise ValidationError("items must be an object keyed by slot id")
    sources = {source["id"]: source for source in plan["sources"]}
    results = []
    questions = {}
    coverage = {source_id: {"source_id": source_id, "planned_slots": 0,
                            "structurally_valid_items": 0, "approved_items": 0}
                for source_id in sources}
    for slot in plan["slots"]:
        item = items.get(slot["id"])
        errors = check_item(slot, sources[slot["source_id"]], item)
        approved = bool(isinstance(item, dict) and item.get("teacher_approved") is True
                        and isinstance(item.get("reviewer"), str) and item["reviewer"].strip()
                        and isinstance(item.get("version"), int) and not isinstance(item.get("version"), bool)
                        and item["version"] > 0 and type(item.get("approved_version")) is int
                        and item["approved_version"] == item["version"])
        results.append({"slot_id": slot["id"], "errors": errors,
                        "status": "teacher_approved" if approved and not errors else "needs_review"})
        entry = coverage[slot["source_id"]]
        entry["planned_slots"] += 1
        entry["structurally_valid_items"] += int(not errors)
        entry["approved_items"] += int(approved and not errors)
        question = item.get("question") if isinstance(item, dict) else None
        if isinstance(question, str) and question.strip():
            normalized = " ".join(unicodedata.normalize("NFKC", question).casefold().split())
            questions.setdefault(normalized, []).append(slot["id"])
    duplicates = [ids for ids in questions.values() if len(ids) > 1]
    unexpected = sorted(set(items) - {slot["id"] for slot in plan["slots"]}, key=str)
    paper_errors = []
    if duplicates:
        paper_errors.append("duplicate question text found")
    if unexpected:
        paper_errors.append("items contain unknown slot ids")
    return {**summary, "items": results, "source_coverage": list(coverage.values()),
            "duplicate_question_slots": duplicates, "unexpected_item_ids": unexpected,
            "paper_errors": paper_errors,
            "ready_for_paper_review": not paper_errors and all(result["status"] == "teacher_approved" for result in results),
            "paper_approved": False}
