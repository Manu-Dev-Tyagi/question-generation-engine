import { parsePortalDraft } from "./draft";
import { validateBlueprint } from "./blueprint";
import { figureStatus, inspectPaperPreflight, type PreflightIssue } from "./paper-preflight";

export type McpPaperReview = {
  status: "needs_attention" | "review_required";
  findings: PreflightIssue[];
  totalMarks: number;
  questionCount: number;
  draftedCount: number;
  figures: {questionId:string;status:"attached" | "missing" | "student_draws" | "none_detected"}[];
};

/** Parses the same export accepted by the portal; never treats the output as approval. */
export function reviewPaperDraft(draftJson: string, mode: "plan" | "paper"): McpPaperReview {
  if (new TextEncoder().encode(draftJson).length > 1_000_000) throw new Error("Draft exceeds the 1 MB limit.");
  const draft = parsePortalDraft(draftJson);
  const findings: PreflightIssue[] = mode === "plan"
    ? validateBlueprint(draft.source, draft.slots, draft.targetMarks, draft.sources).map(message => ({severity:"blocker", message}))
    : inspectPaperPreflight(draft.source, draft.sources, draft.slots, draft.items, draft.targetMarks);
  if (mode === "plan") findings.push({severity:"unchecked",message:"The plan has not been checked for syllabus coverage or teacher approval."});
  return {
    status: findings.some(finding => finding.severity === "blocker") ? "needs_attention" : "review_required",
    findings, totalMarks:draft.targetMarks, questionCount:draft.slots.length,
    draftedCount:draft.slots.filter(slot => !!draft.items[slot.id]?.question.trim()).length,
    figures:draft.slots.filter(slot=>!!draft.items[slot.id]?.question.trim()).map(slot=>({questionId:slot.id,status:figureStatus(draft.items[slot.id])})),
  };
}
