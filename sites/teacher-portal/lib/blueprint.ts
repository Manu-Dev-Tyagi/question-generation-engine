/** Teacher-controlled, source-backed question planning helpers. */
import { FORMATS, SKILLS, STYLES, hasFormatStructure, type QuestionFormat, type Skill, type QuestionStyle } from "./question-design";
export { FORMATS, SKILLS, STYLES } from "./question-design";
export type { QuestionFormat, Skill, QuestionStyle } from "./question-design";
export type QuestionType = "mcq" | "short_answer";
export type BloomLevel = "remember" | "understand" | "apply" | "analyze" | "evaluate";
export type Difficulty = "easy" | "medium" | "hard";
export const FORMAT_LABELS: Record<QuestionFormat,string> = {mcq:"Multiple choice",short_answer:"Short answer",long_answer:"Long answer",very_short_answer:"Very short answer",assertion_reason:"Assertion–reason",case_based:"Case-based",numerical:"Numerical",matching:"Matching",fill_blank:"Fill in the blank"};
export const formatType = (format: QuestionFormat): QuestionType => format === "mcq" || format === "assertion_reason" ? "mcq" : "short_answer";
export type Slot = { id: string; type: QuestionType; marks: number; bloom: BloomLevel; topics: string[]; difficulty: Difficulty; source_quote: string; source_quote_id?:string; source_ids?:string[]; format?:QuestionFormat; skill?:Skill; style?:QuestionStyle; reason?: string; suggested_marks?: string };
export const BLOOM_LEVELS: BloomLevel[] = ["remember", "understand", "apply", "analyze", "evaluate"];
export const MAX_SLOTS = 20;

/** Do not retain a planning excerpt after its source has been deselected. */
export function sourceSelectionPatch(slot:Slot, sourceIds:string[]):Partial<Slot> {
  const selected = Array.from(new Set(sourceIds));
  if (!selected.includes("source-1")) throw new Error("The primary source must remain selected.");
  const excerptId = slot.source_quote_id ?? "source-1";
  return selected.includes(excerptId) ? {source_ids:selected} :
    {source_ids:selected,source_quote_id:"source-1",source_quote:""};
}

export function createSlots(mcqCount: number, shortCount: number): Slot[] {
  if (![mcqCount, shortCount].every(n => Number.isSafeInteger(n) && n >= 0) || mcqCount + shortCount < 1 || mcqCount + shortCount > MAX_SLOTS) throw new Error("Choose between 1 and 20 questions in total.");
  return Array.from({length: mcqCount + shortCount}, (_, index) => {
    const type: QuestionType = index < mcqCount ? "mcq" : "short_answer";
    return {id:`q${index + 1}`, type, marks:type === "mcq" ? 1 : 2, bloom:type === "mcq" ? "remember" : "understand", difficulty:"medium", topics:[], source_quote:""};
  });
}

/** Build exact-sum decimal weights while preserving each teacher-assigned slot level. */
export function bloomWeights(slots: Slot[]): Record<BloomLevel, string> {
  if (!slots.length) throw new Error("Add at least one question.");
  const counts = BLOOM_LEVELS.map(level => slots.filter(slot => slot.bloom === level).length);
  const units = counts.map(count => Math.floor(count * 1_000_000 / slots.length));
  const remainder = 1_000_000 - units.reduce((a,b) => a+b, 0);
  const ranked = counts.map((count,index) => ({index, fraction:(count * 1_000_000) % slots.length})).sort((a,b) => b.fraction - a.fraction || a.index - b.index);
  for (let i = 0; i < remainder; i++) units[ranked[i].index]++;
  return Object.fromEntries(BLOOM_LEVELS.map((level,index) => [level,(units[index] / 1_000_000).toFixed(6)])) as Record<BloomLevel,string>;
}

export function validateBlueprint(source: string, slots: Slot[], targetMarks: number, documents: {id:string;text:string}[] = [{id:"source-1",text:source}]): string[] {
  const errors: string[] = [];
  if (!source.trim()) errors.push("Add source text.");
  if (!slots.length || slots.length > MAX_SLOTS) errors.push("Choose between 1 and 20 questions.");
  if (!Number.isSafeInteger(targetMarks) || targetMarks < 1) errors.push("Enter a positive whole-number marks target.");
  if (slots.some(slot => !Number.isSafeInteger(slot.marks) || slot.marks < 1 || slot.marks > 10)) errors.push("Each question needs 1 to 10 whole marks.");
  if (slots.some(slot => (slot.format && (!FORMATS.includes(slot.format) || formatType(slot.format) !== slot.type)) || (slot.skill && !SKILLS.includes(slot.skill)) || (slot.style && !STYLES.includes(slot.style)))) errors.push("Check each question's format, skill and style.");
  if (slots.some(slot => !slot.topics.length || slot.topics.length > 5 || slot.topics.some(topic => !topic.trim() || topic.length > 200) || new Set(slot.topics.map(topic => topic.normalize("NFKC").trim().toLocaleLowerCase())).size !== slot.topics.length)) errors.push("Give every question one or more distinct topics.");
  if (slots.some(slot => { const id=slot.source_quote_id ?? "source-1"; return !slot.source_quote.trim() || slot.source_quote.length > 1500 || (!!slot.source_ids && !slot.source_ids.includes(id)) || !documents.some(doc=>doc.id===id && doc.text.includes(slot.source_quote)); })) errors.push("Give each question an exact excerpt from an assigned source.");
  if (slots.reduce((sum, slot) => sum + slot.marks, 0) !== targetMarks) errors.push("Question marks do not match the paper target.");
  return errors;
}

/** Reconcile format counts while retaining compatible drafts and stable IDs. */
export function reconcileFormats(existing: Slot[], counts: Partial<Record<QuestionFormat,number>>, suggestions: string[]): Slot[] {
  const count = FORMATS.reduce((sum,format)=>sum+(counts[format] ?? 0),0);
  if (FORMATS.some(format=>!Number.isSafeInteger(counts[format] ?? 0) || (counts[format] ?? 0)<0) || count<1 || count>MAX_SLOTS) throw new Error("Choose between 1 and 20 questions in total.");
  let next = Math.max(0,...existing.map(slot=>/^q[0-9]+$/.test(slot.id)?Number(slot.id.slice(1)):0))+1;
  const result: Slot[] = [];
  for (const format of FORMATS) {
    const old=existing.filter(slot=>(slot.format ?? slot.type)===format);
    for(let i=0;i<(counts[format] ?? 0);i++) {
      if(old[i]) {result.push(old[i]);continue;}
      const type=formatType(format), excerpt=suggestions.length?suggestions[result.length%suggestions.length]:"";
      result.push({id:`q${next++}`,type,format,skill:type==="mcq"?"recall":"explain",style:"direct",marks:type==="mcq"?1:2,bloom:type==="mcq"?"remember":"understand",difficulty:"medium",topics:excerpt?[excerpt]:[],source_quote:excerpt});
    }
  }
  return result;
}

/** Simple text excerpts only; these are not AI suggestions or verified concepts. */
export function sourceSuggestions(source: string): string[] {
  const excerpts = source.split(/(?<=[.!?])\s+|\n+/).map(text => text.trim()).filter(text => text.length >= 15 && text.length <= 200).slice(0, 20);
  const fallback = source.trim().slice(0, 200).trim();
  return excerpts.length ? excerpts : fallback ? [fallback] : [];
}

/** Keep existing slots and their drafts when the teacher changes question counts. */
export function reconcileSlots(existing: Slot[], mcqCount: number, shortCount: number, suggestions: string[]): Slot[] {
  createSlots(mcqCount, shortCount); // Validate counts before changing anything.
  const retained = (["mcq", "short_answer"] as QuestionType[]).flatMap(type => existing.filter(slot => slot.type === type).slice(0, type === "mcq" ? mcqCount : shortCount));
  let next = Math.max(0,...existing.map(slot => /^q[0-9]+$/.test(slot.id) ? Number(slot.id.slice(1)) : 0)) + 1;
  const result: Slot[] = [];
  for (const [type, count] of [["mcq", mcqCount], ["short_answer", shortCount]] as [QuestionType, number][]) {
    const old = retained.filter(slot => slot.type === type);
    for (let i = 0; i < count; i++) {
      if (old[i]) { result.push(old[i]); continue; }
      const excerpt = suggestions.length ? suggestions[result.length % suggestions.length] : "";
      result.push({id:`q${next++}`,type,marks:type === "mcq" ? 1 : 2,bloom:type === "mcq" ? "remember" : "understand",difficulty:"medium",topics:excerpt ? [excerpt] : [],source_quote:excerpt});
    }
  }
  return result;
}

export function forbiddenMcqOption(option: string): boolean {
  const normalized = option.normalize("NFKC").toLocaleLowerCase().replace(/[^a-z0-9\s]/g, "").trim().replace(/\s+/g," ");
  return ["all of the above", "all of above", "none of the above", "none of above"].includes(normalized);
}

/** Minimum visible structure only; correctness still requires teacher review. */
export function matchesFormat(format: QuestionFormat, question: string): boolean {
  return hasFormatStructure(format,question);
}

/** Verify exact decimal weights and the engine's largest-remainder allocation. */
export function weightsMatchSlots(value: unknown, slots: Slot[]): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const weights = value as Record<string,unknown>;
  if (Object.keys(weights).length !== BLOOM_LEVELS.length) return false;
  const units: number[] = [];
  for (const level of BLOOM_LEVELS) {
    const raw = weights[level];
    if (typeof raw !== "string" && typeof raw !== "number") return false;
    const text = String(raw);
    if (!/^(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)$/.test(text)) return false;
    const [whole,fraction=""] = text.split(".");
    units.push(Number(whole)*1_000_000 + Number(fraction.padEnd(6,"0")));
  }
  if (units.reduce((sum,x)=>sum+x,0) !== 1_000_000) return false;
  const counts = units.map(unit=>Math.floor(unit*slots.length/1_000_000));
  const remainder = slots.length - counts.reduce((sum,x)=>sum+x,0);
  const ranked = units.map((unit,index)=>({index,fraction:(unit*slots.length)%1_000_000})).sort((a,b)=>b.fraction-a.fraction || a.index-b.index);
  for(let i=0;i<remainder;i++) counts[ranked[i].index]++;
  return BLOOM_LEVELS.every((level,index)=>slots.filter(slot=>slot.bloom===level).length===counts[index]);
}
