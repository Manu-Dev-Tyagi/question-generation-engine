"""Teacher-editable assessment blueprint suggestions and deterministic preflight.

A caller supplies the proposer. Its output is untrusted and never sets marks,
question types, Bloom quotas, approval state or other durable decisions.
"""

from collections import Counter
from copy import deepcopy
from decimal import Decimal

from .core import (BLOOM_LEVELS, QUESTION_TYPES, ValidationError, allocate_bloom, as_decimal,
                   validate_plan, validate_question_design)

DIFFICULTIES = ("easy", "medium", "hard")
MAX_SLOTS = 100


def _requirements(request):
    if not isinstance(request, dict):
        raise ValidationError("request must be an object")
    sources = request.get("sources")
    if not isinstance(sources, list) or not sources:
        raise ValidationError("at least one source is required")
    source_map = {}
    for source in sources:
        if not isinstance(source, dict) or not isinstance(source.get("id"), str) or not source["id"].strip():
            raise ValidationError("each source requires an id")
        if source["id"] in source_map:
            raise ValidationError("source ids must be unique")
        if not isinstance(source.get("text"), str) or not source["text"].strip():
            raise ValidationError("each source requires text")
        source_map[source["id"]] = source
    specs = request.get("type_specs")
    if not isinstance(specs, list) or not specs:
        raise ValidationError("at least one question type is required")
    counts, clean_specs, marks_total = {}, [], Decimal("0")
    seen_designs = set()
    for spec in specs:
        if not isinstance(spec, dict) or spec.get("type") not in QUESTION_TYPES:
            raise ValidationError("unsupported question type")
        kind, count = spec["type"], spec.get("count")
        validate_question_design(spec, kind)
        design = tuple((field, spec.get(field)) for field in ("format", "skill", "style"))
        if type(count) is not int or count < 1:
            raise ValidationError("question designs must have positive integer counts")
        marks = as_decimal(spec.get("marks"), f"{kind} marks")
        if marks <= 0:
            raise ValidationError("marks must be positive")
        if (kind, design, marks) in seen_designs:
            raise ValidationError("question designs with the same marks must be unique")
        seen_designs.add((kind, design, marks))
        counts[kind] = counts.get(kind, 0) + count
        dimensions = {field: spec[field] for field in ("format", "skill", "style") if field in spec}
        clean_specs.append((kind, count, str(marks), dimensions))
        marks_total += count * marks
    count = sum(counts.values())
    if count > MAX_SLOTS:
        raise ValidationError(f"at most {MAX_SLOTS} questions are supported")
    total = as_decimal(request.get("total_marks"), "total marks")
    if total != marks_total:
        raise ValidationError(f"marks mismatch: requested {total}, question types total {marks_total}")
    quotas = allocate_bloom(count, request.get("bloom_weights"))
    return source_map, clean_specs, {"type_counts": counts, "total_marks": str(total),
                                    "bloom_weights": deepcopy(request["bloom_weights"])}, quotas


def build_blueprint(request, proposer):
    """Build fixed slots and merge one advisory source-backed suggestion per slot.

    The proposer receives a deep copy with ``sources`` and ``slots`` and returns
    ``{"suggestions": [{slot_id, source_id, topics, difficulty, source_quote,
    reason, suggested_marks?}]}``. Suggested marks are advisory and never
    replace the teacher's allocation. Quote matching establishes provenance
    only; teacher review is needed to assess whether it supports the topic.
    """
    source_map, specs, requirements, quotas = _requirements(request)
    if not callable(proposer):
        raise ValidationError("proposer must be callable")
    levels = [level for level in BLOOM_LEVELS for _ in range(quotas[level])]
    fixed = []
    for kind, count, marks, dimensions in specs:
        for _ in range(count):
            index = len(fixed)
            fixed.append({"id": f"q{index + 1}", "type": kind, "marks": marks,
                          "bloom": levels[index], **deepcopy(dimensions)})
    payload = {"sources": deepcopy(request["sources"]), "slots": deepcopy(fixed)}
    try:
        response = proposer(payload)
    except Exception as exc:
        raise ValidationError("topic suggestion failed") from exc
    if not isinstance(response, dict) or set(response) != {"suggestions"} or not isinstance(response["suggestions"], list):
        raise ValidationError("invalid topic suggestion response")
    suggestions = {}
    fields = {"slot_id", "source_id", "topics", "difficulty", "source_quote", "reason"}
    fixed_ids = {slot["id"] for slot in fixed}
    for suggestion in response["suggestions"]:
        if not isinstance(suggestion, dict) or not fields.issubset(suggestion) or set(suggestion) - fields - {"suggested_marks"}:
            raise ValidationError("each suggestion must include only the specified fields")
        slot_id, source_id = suggestion["slot_id"], suggestion["source_id"]
        if not isinstance(slot_id, str) or slot_id not in fixed_ids or slot_id in suggestions:
            raise ValidationError("invalid or duplicate suggested slot id")
        if not isinstance(source_id, str) or source_id not in source_map:
            raise ValidationError(f"{slot_id}: suggested source is not in the request")
        quote, reason = suggestion["source_quote"], suggestion["reason"]
        if not isinstance(quote, str) or not quote.strip() or len(quote) > 1500 or quote not in source_map[source_id]["text"]:
            raise ValidationError(f"{slot_id}: suggested quote must exist in the assigned source")
        if not isinstance(reason, str) or not reason.strip() or len(reason) > 500:
            raise ValidationError(f"{slot_id}: a suggestion reason is required")
        if "suggested_marks" in suggestion:
            suggested_marks = as_decimal(suggestion["suggested_marks"], f"{slot_id} suggested marks")
            if not Decimal("0") < suggested_marks <= Decimal("100"):
                raise ValidationError(f"{slot_id}: suggested marks must be greater than zero and at most 100")
        suggestions[slot_id] = suggestion
    if set(suggestions) != fixed_ids:
        raise ValidationError("one suggestion is required for every slot")
    slots = []
    for slot in fixed:
        suggestion = suggestions[slot["id"]]
        result = {**slot, **{key: deepcopy(suggestion[key]) for key in
                  ("source_id", "topics", "difficulty", "source_quote", "reason")}}
        if "suggested_marks" in suggestion:
            result["suggested_marks"] = str(as_decimal(suggestion["suggested_marks"], "suggested marks"))
        slots.append(result)
    plan = {"total_marks": requirements["total_marks"], "bloom_weights": deepcopy(requirements["bloom_weights"]),
            "sources": deepcopy(request["sources"]), "slots": slots}
    validate_plan(plan)
    return {"status": "suggested", "requirements": requirements, "plan": plan}


def preflight_blueprint(blueprint):
    """Report hard structural conflicts before generation; no semantic guarantee."""
    errors = []
    if not isinstance(blueprint, dict) or not isinstance(blueprint.get("requirements"), dict):
        return {"valid": False, "errors": ["blueprint requirements are missing"], "summary": None}
    plan, requirements = blueprint.get("plan"), blueprint["requirements"]
    try:
        summary = validate_plan(plan)
        if as_decimal(plan.get("total_marks"), "total marks") != as_decimal(requirements.get("total_marks"), "required marks"):
            errors.append("total marks differ from the requested total")
        counts = dict(Counter(slot["type"] for slot in plan["slots"]))
        if counts != requirements.get("type_counts"):
            errors.append("question type counts differ from the request")
        if plan.get("bloom_weights") != requirements.get("bloom_weights"):
            errors.append("Bloom distribution differs from the request")
        sources = {source["id"]: source["text"] for source in plan["sources"]}
        for slot in plan["slots"]:
            quote = slot.get("source_quote")
            if not isinstance(quote, str) or not quote.strip() or quote not in sources[slot["source_id"]]:
                errors.append(f"{slot['id']}: source quote is missing or does not match")
    except (ValidationError, KeyError, TypeError) as exc:
        return {"valid": False, "errors": [str(exc)], "summary": None}
    return {"valid": not errors, "errors": errors, "summary": summary}
