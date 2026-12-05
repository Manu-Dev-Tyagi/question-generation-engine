import { bloomWeights, type BloomLevel, type Difficulty, type Slot } from "./blueprint";
import { formatType, type QuestionFormat } from "./question-design";
import { parsePortalDraft } from "./draft";

export type PaperPlanInput = {
  title: string; subject: string; grade: string; board?: string; total_marks: number;
  sources: {title: string; text: string; provenance?: "teacher_provided" | "ai_generated" | "unknown"}[];
  questions: {topics: string[]; format: QuestionFormat; marks: number; bloom: BloomLevel; difficulty: Difficulty}[];
};

/** Construct the portal's canonical format on the server, never in the model. */
export function buildMcpDraft(input: PaperPlanInput) {
  const actual = input.questions.reduce((sum, question) => sum + question.marks, 0);
  if (actual !== input.total_marks) throw new Error(`Question marks total ${actual}; expected ${input.total_marks}.`);
  const sources = input.sources.map((source, index) => ({id:`source-${index + 1}`, ...source,provenance:source.provenance ?? "unknown" as const}));
  const slots: Slot[] = input.questions.map((question, index) => ({
    id:`q${index + 1}`, type:formatType(question.format), ...question,
    source_quote:"", source_quote_id:"source-1", source_ids:sources.map(source=>source.id),
  }));
  const draft = {
    metadata:{topic:input.title,subject:input.subject,grade:input.grade,board:input.board ?? ""},
    plan:{total_marks:input.total_marks,bloom_weights:bloomWeights(slots),sources,slots:slots.map(slot=>({...slot,source_id:"source-1"}))},
    items:{},
  };
  parsePortalDraft(JSON.stringify(draft));
  return draft;
}
