import { forbiddenMcqOption, matchesFormat, validateBlueprint, type Slot } from "./blueprint";
import { validateEvidenceAndMarks } from "./item-evidence";
import type { Item, SourceDocument } from "./draft";
import { inspectPaperQuality } from "./paper-quality";

export type PreflightIssue = { severity: "blocker" | "warning" | "unchecked"; message: string; questionId?: string };
/** Draft-only checks: no result here certifies a question or approves a paper. */
export function inspectPaperPreflight(source: string, sources: SourceDocument[], slots: Slot[], items: Record<string, Item>, targetMarks: number): PreflightIssue[] {
  const issues: PreflightIssue[] = validateBlueprint(source, slots, targetMarks, sources).map(message => ({severity:"blocker",message}));
  for (const [index, slot] of slots.entries()) {
    const item = items[slot.id]; const label = `Question ${index + 1}`;
    const add = (severity: PreflightIssue["severity"], message: string) => issues.push({severity, message:`${label}: ${message}`, questionId:slot.id});
    if (!item?.question.trim()) { add("blocker", "Question draft is missing."); continue; }
    if (!item.image && /\b(?:shown|given|provided|illustrated|following|above|below)\s+(?:(?:in|the|a)\s+){0,3}(?:figure|diagram|image|illustration)\b|\b(?:figure|diagram|image|illustration)\s+(?:shown|given|provided|above|below)\b/i.test(item.question)) add("blocker", "The question refers to a figure, but no image is attached.");
    if (item.image) add("unchecked", "Check that the figure loads, is accurate, has permission for use and appears correctly in the student preview.");
    if (!item.answer.trim()) add("blocker", "Expected answer is missing.");
    if (!matchesFormat(slot.format ?? slot.type,item.question)) add("blocker", "Required format structure is missing.");
    const assigned = sources.filter(doc => !slot.source_ids || slot.source_ids.includes(doc.id));
    if (!item.quote?.trim() || !assigned.some(doc => doc.text.includes(item.quote))) add("blocker", "An exact source excerpt is required.");
    if (!item.evidence || !item.marking_points) add("unchecked", "Structured evidence and marking points have not been checked.");
    else if (validateEvidenceAndMarks(item as unknown as Record<string,unknown>,assigned,slot.topics,slot.marks).length) add("blocker", "Check source evidence and marking totals.");
    if (slot.type === "mcq") {
      const options = item.options;
      if (!options || options.length !== 4 || options.some(option => !option.trim() || forbiddenMcqOption(option)) || new Set(options.map(option => option.trim().toLocaleLowerCase())).size !== 4 || !options.includes(item.answer)) add("blocker", "Four distinct choices and a matching answer are required.");
    }
    if (!item.teacher_approved || item.approved_version !== item.version || !item.reviewer?.trim()) add("unchecked", "The current version has no recorded teacher review.");
  }
  for (const finding of inspectPaperQuality(slots,items)) {
    if (finding.code !== "missing_drafts") issues.push({severity:"warning",message:finding.message,...(finding.questionId ? {questionId:finding.questionId} : {})});
  }
  issues.push({severity:"unchecked",message:"Whole-paper accuracy, source support, syllabus coverage and final teacher approval are not automatically verified."});
  return issues;
}
