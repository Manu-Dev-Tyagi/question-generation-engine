/** Heuristic checks are review prompts, not judgments of correctness or syllabus compliance. */
export type QualitySlot = { id: string; type: string; format?: string; marks: number | string; topics: string[] };
export type QualityItem = { question: string; answer: string; options?: string[]; marking_points?: { criterion: string; marks: number | string }[] };
export type QualityFinding = { code: string; message: string; questionId?: string };

/** Review only drafted questions; missing drafts are reported separately. */
export function inspectPaperQuality(slots: readonly QualitySlot[], items: Record<string, QualityItem>): QualityFinding[] {
  const findings: QualityFinding[] = [];
  const add = (code: string, message: string, questionId?: string) => findings.push({ code, message, ...(questionId ? { questionId } : {}) });
  const choicePositions = [0, 0, 0, 0];
  const seenQuestions = new Map<string, number>();
  const missing = slots.filter(slot => !items[slot.id]?.question?.trim());
  if (missing.length) add("missing_drafts", `${missing.length} planned question${missing.length === 1 ? " has" : "s have"} no draft. Coverage is incomplete.`);
  for (const [index, slot] of slots.entries()) {
    const item = items[slot.id];
    if (!item?.question?.trim()) continue;
    const question = item.question.toLowerCase();
    const answer = (item.answer ?? "").trim();
    const name = `Question ${index + 1}`;
    // Exact wording can be intentional (for example, different choices), so this
    // is a review warning rather than an automatic rejection.
    const normalizedQuestion = item.question.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase();
    const previousIndex = seenQuestions.get(normalizedQuestion);
    if (previousIndex !== undefined) {
      add("duplicate_question", `${name} repeats the wording of Question ${previousIndex + 1}. Check whether both are needed.`, slot.id);
    } else {
      seenQuestions.set(normalizedQuestion, index);
    }
    if (Array.isArray(item.options) && item.options.length === 4) {
      const match = item.options.findIndex(option => option.trim() && option.trim() === answer);
      if (match >= 0) {
        choicePositions[match]++;
        const distractorLengths = item.options.filter((_, i) => i !== match).map(option => option.trim().length).sort((a, b) => a - b);
        if (distractorLengths[1] >= 15 && item.options[match].trim().length >= 40 && item.options[match].trim().length >= distractorLengths[1] * 1.5) {
          add("choice_length", `${name} has a much longer correct option than most distractors. Check for an unintended answer clue.`, slot.id);
        }
      }
    }
    if (/\b(?:from|according to|based on)\s+(?:the\s+)?(?:provided\s+)?(?:text|passage|source)\b/i.test(question)) {
      add("source_reference", `${name} refers to source material. Check that students will receive the referenced material.`, slot.id);
    }
    if ((slot.format ?? slot.type) === "numerical") {
      if (/\b(?:show|showing)\b.{0,25}\bwork(?:ing)?\b/i.test(question) && answer && !/(?:=|\b(?:working|substitut|formula|calculation)\b)/i.test(answer)) {
        add("missing_working", `${name} asks for working, but its answer appears to contain only a result.`, slot.id);
      }
      if (Number(slot.marks) >= 5 && !/\b(?:derive|compare|explain|justify|discuss|also|then|hence|and\s+(?:find|calculate|determine|explain|compare))\b/i.test(question)) {
        add("numerical_marks", `${name} is a numerical worth ${slot.marks} marks. Check that the work and marking points justify the allocation.`, slot.id);
      }
    }
    if (slot.type === "mcq" || (slot.format ?? slot.type) === "numerical") continue;
    const criteria = Array.isArray(item.marking_points) ? item.marking_points : [];
    if ((slot.format ?? slot.type) === "long_answer" && Number(slot.marks) >= 7 && criteria.length > 0 && criteria.length <= 3) {
      add("extended_marks", `${name} awards ${slot.marks} marks across ${criteria.length} marking criteria. Check that each criterion identifies enough distinct work.`, slot.id);
    }
    const asksFormula = /\b(?:formula|equation|expression|derive|derivation|relationship)\b/i.test(question) || /\bhow\b.{0,80}\b(?:given|expressed)\b/i.test(question);
    const asksDefinition = /\b(?:define|definition|meaning|what\s+(?:is|are)|explain\s+what)\b/i.test(question);
    if (!asksFormula && criteria.some(point => /\b(?:state|states|stating|give|gives|write|writes)\b.{0,45}\b(?:formula|equation|expression)\b/i.test(point.criterion))) {
      add("rubric_formula", `${name} awards a formula explicitly. Check that the task asks for it or that it is necessary to the answer.`, slot.id);
    }
    if (!asksDefinition && criteria.some(point => /\b(?:define|defines|definition of)\b/i.test(point.criterion))) {
      add("rubric_definition", `${name} awards a definition. Check that the question asks for it or needs it to answer.`, slot.id);
    }
    if (!/\b90\s*(?:°|degrees?)/i.test(question) && criteria.some(point => /\b(?:zero|reference)\b.{0,60}\b90\s*(?:°|degrees?)/i.test(point.criterion))) {
      add("rubric_specific_angle", `${name} awards the 90° reference point; check whether the question asks for it.`, slot.id);
    }
  }
  const totalChoices = choicePositions.reduce((sum, count) => sum + count, 0);
  const max = Math.max(...choicePositions);
  if (totalChoices >= 4 && max / totalChoices >= 0.7) {
    const letter = String.fromCharCode(65 + choicePositions.indexOf(max));
    add("choice_balance", `${max} of ${totalChoices} multiple-choice answers are option ${letter}. Review answer-position balance before use.`);
  }
  return findings;
}

/** Counts topics named in the teacher's plan; this does not infer syllabus coverage. */
export function plannedTopicCoverage(slots: readonly QualitySlot[], items: Record<string, QualityItem>): { planned: number; drafted: number } {
  const planned = new Set<string>();
  const drafted = new Set<string>();
  for (const slot of slots) for (const topic of slot.topics) {
    const value = topic.normalize("NFKC").trim().toLocaleLowerCase();
    if (!value) continue;
    planned.add(value);
    if (items[slot.id]?.question?.trim()) drafted.add(value);
  }
  return { planned: planned.size, drafted: drafted.size };
}
