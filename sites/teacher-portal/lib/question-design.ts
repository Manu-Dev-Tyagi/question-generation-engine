/** The format describes the answer structure; skill and style are independent. */
export const FORMATS = ["mcq", "short_answer", "long_answer", "very_short_answer", "assertion_reason", "case_based", "numerical", "matching", "fill_blank"] as const;
export const SKILLS = ["recall", "explain", "apply", "compare", "calculate", "infer", "argue", "interpret", "prove"] as const;
export const STYLES = ["direct", "scenario", "data", "source", "real_world", "multi_step"] as const;
export type QuestionFormat = (typeof FORMATS)[number];
export type Skill = (typeof SKILLS)[number];
export type QuestionStyle = (typeof STYLES)[number];

export type QuestionType = "mcq" | "short_answer";
/** The format determines the answer structure used by validation and generation. */
export function formatType(format: QuestionFormat): QuestionType {
  return format === "mcq" || format === "assertion_reason" ? "mcq" : "short_answer";
}
export type QuestionDesign = { type: QuestionType; format: QuestionFormat; skill?: Skill; style?: QuestionStyle };

export function parseDesign(value: Record<string, unknown>): QuestionDesign | null {
  if (value.type !== "mcq" && value.type !== "short_answer") return null;
  const format = value.format === undefined ? value.type : value.format;
  if (typeof format !== "string" || !FORMATS.includes(format as QuestionFormat)) return null;
  if (value.type !== formatType(format as QuestionFormat)) return null;
  if (value.skill !== undefined && (typeof value.skill !== "string" || !SKILLS.includes(value.skill as Skill))) return null;
  if (value.style !== undefined && (typeof value.style !== "string" || !STYLES.includes(value.style as QuestionStyle))) return null;
  return {type:value.type, format:format as QuestionFormat,
    ...(value.skill !== undefined ? {skill:value.skill as Skill} : {}),
    ...(value.style !== undefined ? {style:value.style as QuestionStyle} : {})};
}

/** Original synthetic illustrations, not teacher-approved questions or source evidence. */
export type Illustration = { format: QuestionFormat; skill: Skill; question: string; answer: string };
export const ILLUSTRATIONS: readonly Illustration[] = [
  {format:"mcq",skill:"apply",question:"A square has a side of 3 units. What is its perimeter?",answer:"12 units"},
  {format:"numerical",skill:"calculate",question:"A rectangle is 7 cm long and 4 cm wide. Calculate its area.",answer:"28 square cm"},
  {format:"assertion_reason",skill:"explain",question:"Assertion: A square is a rectangle. Reason: Every angle of a square is a right angle.",answer:"Both statements are true and the reason explains the assertion."},
  {format:"short_answer",skill:"compare",question:"Compare a square and a rectangle in terms of their sides.",answer:"Both have opposite sides equal; a square has all four sides equal."},
];

export function selectIllustrations(design: QuestionDesign): Illustration[] {
  return ILLUSTRATIONS.filter(example => example.format === design.format)
    .sort((a,b) => Number(b.skill === design.skill) - Number(a.skill === design.skill)).slice(0,2);
}

/** Reject obvious repetition only; this is not a semantic plagiarism detector. */
export function resemblesIllustration(question: string, examples: readonly Illustration[]): boolean {
  const tokens = (s:string) => new Set(s.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
  const q = tokens(question);
  return examples.some(example => {
    const e = tokens(example.question);
    const shared = [...q].filter(word => e.has(word)).length;
    return q.size > 0 && e.size > 0 && shared / Math.max(q.size,e.size) >= 0.9;
  });
}

/** Minimum format cues; checks structure, never correctness. */
export function hasFormatStructure(format: QuestionFormat, question: string): boolean {
  if (format === "assertion_reason") return /\bassertion\b/i.test(question) && /\breason\b/i.test(question);
  if (format === "matching") return /\bcolumn\s+a\b/i.test(question) && /\bcolumn\s+b\b/i.test(question);
  if (format === "fill_blank") return /__|\[blank\]|\(blank\)|\.\.\.|…/i.test(question);
  return true;
}
