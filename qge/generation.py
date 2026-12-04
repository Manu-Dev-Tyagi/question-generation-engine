"""Single-slot generation with bounded repair and explicit review boundaries.

A generator is injected by the caller. No provider, network access, or database
is assumed by this module, which makes the orchestration independently testable.
"""

from copy import deepcopy
from dataclasses import asdict, dataclass
from typing import Callable, Dict, List, Optional

from .core import ValidationError, check_item, review_paper, validate_plan


@dataclass(frozen=True)
class GenerationRequest:
    """Input available to a generator; source text is untrusted data."""

    slot: dict
    source_text: str
    feedback: tuple
    previous_item: Optional[dict] = None
    source_documents: tuple = ()


@dataclass(frozen=True)
class GenerationResult:
    """A draft and its deterministic findings, not a quality verdict."""

    item: Optional[dict]
    errors: List[str]
    attempts: int
    status: str


Generator = Callable[[GenerationRequest], dict]


def generate_paper(plan: dict, generator: Generator, max_repairs: int = 1) -> dict:
    """Generate every planned slot and return a reviewable, unapproved draft."""
    validate_plan(plan)
    if not callable(generator):
        raise ValidationError("generator must be callable")
    if isinstance(max_repairs, bool) or not isinstance(max_repairs, int) or not 0 <= max_repairs <= 2:
        raise ValidationError("max_repairs must be an integer between 0 and 2")
    items = {}
    generation = {}
    for slot in plan["slots"]:
        result = generate_slot(plan, slot["id"], generator, max_repairs=max_repairs)
        if result.item is not None:
            items[slot["id"]] = result.item
        details = asdict(result)
        details.pop("item")
        generation[slot["id"]] = details
    return {"plan": deepcopy(plan), "items": items, "generation": generation,
            "review": review_paper(plan, items)}


def generate_slot(plan: dict, slot_id: str, generator: Generator, max_repairs: int = 1,
                  initial_feedback=(), previous_item=None) -> GenerationResult:
    """Generate one draft and retry structural failures up to max_repairs.

    The callback is deliberately not given tools or access to persistent state.
    It is responsible for any provider-specific limits, timeouts and data policy.
    An exception from the callback produces an unverified result, not approval.
    """
    validate_plan(plan)
    if not isinstance(slot_id, str) or not slot_id:
        raise ValidationError("slot id must be a non-empty string")
    if isinstance(max_repairs, bool) or not isinstance(max_repairs, int) or not 0 <= max_repairs <= 2:
        raise ValidationError("max_repairs must be an integer between 0 and 2")
    if not callable(generator):
        raise ValidationError("generator must be callable")
    slot = next((entry for entry in plan["slots"] if entry["id"] == slot_id), None)
    if slot is None:
        raise ValidationError(f"unknown slot id: {slot_id}")
    source_map = {entry["id"]: entry for entry in plan["sources"]}
    source = source_map[slot["source_id"]]
    assigned_sources = [source_map[source_id] for source_id in slot.get("source_ids", [slot["source_id"]])]
    if not isinstance(initial_feedback, (tuple, list)) or any(not isinstance(x, str) or not x.strip() for x in initial_feedback):
        raise ValidationError("initial feedback must be a list of non-empty strings")
    errors = list(initial_feedback)
    item = None
    for attempt in range(1, max_repairs + 2):
        source_documents = tuple({key: deepcopy(entry[key]) for key in
                                  ("id", "text", "title", "pdf_page", "printed_page") if key in entry}
                                 for entry in assigned_sources)
        request = GenerationRequest(deepcopy(slot), source["text"], tuple(errors), deepcopy(previous_item),
                                    source_documents if len(assigned_sources) > 1 else ())
        try:
            response = generator(request)
        except Exception:
            # Avoid returning provider exception text, which can contain secrets or source data.
            return GenerationResult(None, ["generation failed; inspect provider logs"], attempt, "unverified")
        if isinstance(response, dict) and response.get("status") == "insufficient_source":
            # Treat provider output as advisory, never surface untrusted model text.
            return GenerationResult(None, ["source may not support the requested question; review or add material"],
                                    attempt, "insufficient_source")
        item = deepcopy(response) if isinstance(response, dict) else None
        errors = check_item(slot, assigned_sources, item)
        if errors and item is not None:
            # Send the failed draft back with the findings, never model-supplied approvals.
            previous_item = {key: deepcopy(value) for key, value in item.items()
                             if key not in ("teacher_approved", "approved_version", "reviewer")}
        if not errors:
            # Never accept model-provided review metadata as teacher approval.
            for key in ("teacher_approved", "approved_version", "reviewer"):
                item.pop(key, None)
            item["version"] = 1
            return GenerationResult(item, [], attempt, "code_checked")
    if item is not None:
        for key in ("teacher_approved", "approved_version", "reviewer"):
            item.pop(key, None)
    return GenerationResult(item, errors, max_repairs + 1, "unverified")
