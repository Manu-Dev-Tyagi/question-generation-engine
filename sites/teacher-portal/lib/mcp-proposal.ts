import { z } from "zod";
import { parsePortalDraft } from "./draft";
import { forbiddenMcqOption } from "./blueprint";
import { hasFormatStructure } from "./question-design";
import { validateEvidenceAndMarks } from "./item-evidence";
import { duplicatesExistingQuestion } from "./duplicate-question";
import { reviewPaperDraft } from "./mcp-review";

// Deliberately excludes image references and review metadata supplied by the host.
export const proposalSchema = z.object({
  question:z.string().trim().min(1).max(4000), answer:z.string().trim().min(1).max(4000),
  quote:z.string().min(1).max(1500),
  evidence:z.array(z.object({topic:z.string().min(1).max(200),quote:z.string().min(1).max(1500),source_id:z.string().max(50).optional()}).strict()).min(1).max(20),
  marking_points:z.array(z.object({criterion:z.string().min(1).max(1000),marks:z.union([z.number(),z.string().max(30)])}).strict()).min(1).max(50),
  options:z.array(z.string().min(1).max(1000)).length(4).optional(),
}).strict();
export type QuestionProposal = z.infer<typeof proposalSchema>;

/** Rebuild a candidate from the owner-scoped saved draft. Never trust a caller's paper snapshot. */
export function applyQuestionProposal(savedDraft:unknown, questionId:string, input:unknown) {
  const proposal=proposalSchema.parse(input);
  const raw=structuredClone(savedDraft) as {items:Record<string,unknown>;plan:{slots:Array<{id:string;source_quote?:string;source_quote_id?:string}>}};
  const draft=parsePortalDraft(JSON.stringify(raw));
  const slot=draft.slots.find(entry=>entry.id===questionId);
  if (!slot) throw new Error("Question slot not found.");
  const assigned=slot.source_ids ? draft.sources.filter(doc=>slot.source_ids!.includes(doc.id)) : draft.sources;
  const evidenceErrors=validateEvidenceAndMarks(proposal,assigned,slot.topics,slot.marks);
  if(evidenceErrors.length) throw new Error(evidenceErrors.join(" "));
  if(!hasFormatStructure(slot.format ?? slot.type,proposal.question)) throw new Error("The question is missing the required format structure.");
  if(slot.type==="mcq") {
    if(!proposal.options || proposal.options.some(option=>!option.trim() || forbiddenMcqOption(option)) || new Set(proposal.options.map(option=>option.trim().toLocaleLowerCase())).size!==4 || !proposal.options.includes(proposal.answer)) throw new Error("Four distinct choices and a matching answer are required.");
  } else if(proposal.options) throw new Error("This question format does not accept options.");
  const others=draft.slots.filter(entry=>entry.id!==questionId && draft.items[entry.id]).map(entry=>({question:draft.items[entry.id].question,answer:draft.items[entry.id].answer,quote:draft.items[entry.id].quote,source_id:draft.items[entry.id].evidence?.[0]?.source_id}));
  if(duplicatesExistingQuestion(proposal.question,others,proposal.answer,proposal.quote,proposal.evidence[0]?.source_id ?? "source-1")) throw new Error("This question is too similar to an existing draft.");
  const current=draft.items[questionId] ?? null;
  // Keep the existing teacher-owned attachment, but never accept a host-supplied image reference.
  raw.items[questionId]={...proposal,version:(current?.version ?? 0)+1,...(current?.image ? {image:current.image} : {})};
  const rawSlot=raw.plan.slots.find(entry=>entry.id===questionId)!;
  rawSlot.source_quote=proposal.quote;
  rawSlot.source_quote_id=proposal.evidence[0].source_id ?? assigned[0].id;
  parsePortalDraft(JSON.stringify(raw));
  const review=reviewPaperDraft(JSON.stringify(raw),"paper");
  const relevant=review.findings.filter(finding=>finding.questionId===questionId);
  const blockers=relevant.filter(finding=>finding.severity==="blocker");
  if(blockers.length) throw new Error(blockers.map(finding=>finding.message).join(" "));
  return {draft:raw,current,proposed:raw.items[questionId],findings:relevant};
}
