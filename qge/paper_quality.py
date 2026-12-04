"""Advisory repetition signals; these are not semantic equivalence verdicts."""

import re
import unicodedata
from itertools import combinations


def _words(text):
    return set(re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", text).casefold()))


def _topics(slot):
    topics = slot.get("topics", [])
    if not isinstance(topics, list):
        return frozenset()
    return frozenset(" ".join(unicodedata.normalize("NFKC", topic).casefold().split())
                     for topic in topics if isinstance(topic, str) and topic.strip())


def repetition_findings(records, *, max_records=100):
    """Compare draft questions from one or more papers without mutating them.

    Each record has paper_id, slot and item. Word overlap and shared assigned
    topic/skill can produce false positives and cannot establish duplication.
    """
    if not isinstance(records, list) or len(records) > max_records:
        raise ValueError(f"expected a list of at most {max_records} questions")
    prepared = []
    for record in records:
        if not isinstance(record, dict) or not isinstance(record.get("slot"), dict) or not isinstance(record.get("item"), dict):
            raise ValueError("each record needs a slot and item")
        slot, item = record["slot"], record["item"]
        paper, sid, question = record.get("paper_id"), slot.get("id"), item.get("question")
        if not all(isinstance(x, str) and x.strip() for x in (paper, sid, question)):
            raise ValueError("paper_id, slot id and question are required")
        prepared.append((paper, sid, slot, _words(question)))
    findings = []
    for left, right in combinations(prepared, 2):
        paper_a, id_a, slot_a, words_a = left
        paper_b, id_b, slot_b, words_b = right
        if paper_a == paper_b and id_a == id_b:
            continue
        union = words_a | words_b
        similarity = len(words_a & words_b) / len(union) if union else 0
        same_design = bool(_topics(slot_a)) and _topics(slot_a) == _topics(slot_b) and bool(slot_a.get("skill")) and slot_a.get("skill") == slot_b.get("skill")
        reasons = []
        if similarity >= 0.55 and min(len(words_a), len(words_b)) >= 5:
            reasons.append("similar wording")
        if same_design:
            reasons.append("same assigned topics and skill")
        if reasons:
            findings.append({"questions": [{"paper_id": paper_a, "slot_id": id_a},
                                            {"paper_id": paper_b, "slot_id": id_b}],
                             "signals": reasons, "word_overlap": round(similarity, 3),
                             "status": "needs_teacher_review"})
    return findings
