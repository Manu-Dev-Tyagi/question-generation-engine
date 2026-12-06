import { BLOOM_LEVELS, FORMATS, SKILLS, STYLES, MAX_SLOTS, formatType, matchesFormat, forbiddenMcqOption, weightsMatchSlots, type Slot } from "./blueprint";
import { validateEvidenceAndMarks } from "./item-evidence";
import { repairEmbeddedOptions } from "./embedded-options";
import { validQuestionImage, type QuestionImage } from "./question-image";
export type { Slot } from "./blueprint";
export type SourceDocument = { id: string; text: string; title?: string; provenance?: "teacher_provided" | "ai_generated" | "unknown"; pdf_page?: number | null; printed_page?: string | null; library_reference?: {source_id:string;chunk_id:string;source_url:string|null;declared_provenance:"teacher_provided"|"web_extracted"|"ai_generated"|"unknown"} };
export type Evidence = { topic: string; quote: string; source_id?: string };
export type MarkingPoint = { criterion: string; marks: number | string };
export type RepairMetadata = {kind:"quote_alias"; original_quote:string} | {kind:"embedded_options";original_question:string;original_answer:string};
export type Item = { image?: QuestionImage; question: string; answer: string; quote: string; evidence?: Evidence[]; marking_points?: MarkingPoint[]; repair_metadata?:RepairMetadata; options?: string[]; version: number; teacher_approved?: boolean; approved_version?: number; reviewer?: string };
export type PortalDraft = { source: string; sources: SourceDocument[]; topic: string; subject:string; grade:string; board:string; syllabusOutcomes:string; slots: Slot[]; items: Record<string, Item>; targetMarks: number; sourcePage: {pdfPage:number|null; printedPage:string|null}|null };
const object = (value: unknown): Record<string, unknown> | null => value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const fail = (message: string): never => { throw new Error(message); };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function parseLibraryReference(value:unknown):NonNullable<SourceDocument["library_reference"]> {
  const data=object(value);
  if(!data || typeof data.source_id!=="string" || !uuid.test(data.source_id) || typeof data.chunk_id!=="string" || !uuid.test(data.chunk_id) || !["teacher_provided","web_extracted","ai_generated","unknown"].includes(String(data.declared_provenance))) return fail("A library source reference is invalid.");
  let sourceUrl:string|null=null;
  if(data.source_url!==null) {
    if(typeof data.source_url!=="string" || data.source_url.length>2000) return fail("A library source URL is invalid.");
    try {const url=new URL(data.source_url);if(url.protocol!=="https:" || url.username || url.password) return fail("A library source URL is invalid.");sourceUrl=url.href;}
    catch{return fail("A library source URL is invalid.");}
  }
  return {source_id:data.source_id,chunk_id:data.chunk_id,source_url:sourceUrl,declared_provenance:data.declared_provenance as NonNullable<SourceDocument["library_reference"]>["declared_provenance"]};
}

/** Audit metadata is untrusted on import and must point to an assigned source. */
export function parseRepairMetadata(value:unknown, sources:SourceDocument[], evidence:Evidence[] | undefined, item?:Pick<Item,"question"|"answer"|"options">):RepairMetadata {
  const data=object(value);
  if (data?.kind==="embedded_options") {
    if (typeof data.original_question!=="string" || typeof data.original_answer!=="string" || !item) throw new Error("Invalid options-repair metadata.");
    const extracted=repairEmbeddedOptions({question:data.original_question,answer:data.original_answer});
    if (!extracted.repair_metadata || extracted.item.question!==item.question || extracted.item.answer!==item.answer ||
        !Array.isArray(extracted.item.options) || !Array.isArray(item.options) ||
        extracted.item.options.length!==item.options.length || extracted.item.options.some((option,index)=>option!==item.options![index])) throw new Error("Invalid options-repair metadata.");
    return extracted.repair_metadata;
  }
  const first=evidence?.[0], sourceId=first?.source_id ?? (sources.length===1 ? sources[0].id : undefined);
  const source=sources.find(entry=>entry.id===sourceId);
  if (!data || data.kind!=="quote_alias" || typeof data.original_quote!=="string" || !data.original_quote.trim() ||
      data.original_quote.length>1500 || !first || data.original_quote===first.quote || !source?.text.includes(data.original_quote)) {
    throw new Error("Invalid evidence-repair metadata.");
  }
  return {kind:"quote_alias",original_quote:data.original_quote};
}

/** Structure/provenance checks only. An exact quote does not establish semantic support. */
export function validEvidenceAndMarks(item: Item, slot: Slot, source: string | SourceDocument[]): boolean {
  if (item.evidence === undefined && item.marking_points === undefined) return true;
  return validateEvidenceAndMarks(item as unknown as Record<string,unknown>,source,slot.topics,slot.marks).length === 0;
}

/** Advisory similarities only: teachers decide whether questions actually overlap. */
export function questionOverlapHints(slots: Slot[], items: Record<string, Item>, selectedId: string): string[] {
  const current = items[selectedId], slot = slots.find(entry => entry.id === selectedId);
  if (!current?.question.trim() || !slot) return [];
  const words = (text: string) => new Set((text.normalize("NFKC").toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(word => word.length > 3));
  const ownWords = words(current.question), ownTopics = new Set(slot.topics.map(topic => topic.trim().toLocaleLowerCase()).filter(Boolean));
  return slots.flatMap((other, index) => {
    const candidate = items[other.id];
    if (other.id === selectedId || !candidate?.question.trim()) return [];
    const otherWords = words(candidate.question), common = [...ownWords].filter(word => otherWords.has(word)).length;
    const union = new Set([...ownWords, ...otherWords]).size;
    const sharedTopics = other.topics.map(topic => topic.trim()).filter(topic => ownTopics.has(topic.toLocaleLowerCase()));
    const ownEvidence = current.evidence ?? (current.quote ? [{quote:current.quote,source_id:"source-1"}] : []);
    const otherEvidence = candidate.evidence ?? (candidate.quote ? [{quote:candidate.quote,source_id:"source-1"}] : []);
    const sharedPassage = ownEvidence.some(a => a.quote?.trim() && otherEvidence.some(b => b.quote?.trim() && (a.source_id ?? "source-1") === (b.source_id ?? "source-1") && a.quote.normalize("NFKC").trim() === b.quote.normalize("NFKC").trim()));
    if (sharedPassage) return [`Question ${index + 1} uses the same source excerpt; check that the questions assess different ideas.`];
    if (union && common / union >= 0.6) return [`Question ${index + 1} has similar wording; compare the two drafts.`];
    if (sharedTopics.length && slot.skill === other.skill) return [`Question ${index + 1} shares topic and skill (${sharedTopics.join(", ")}); check for repetition.`];
    return [];
  });
}

/** Import editable partial drafts; never trust a stale or malformed approval. */
export function parsePortalDraft(text: string): PortalDraft {
  let root: Record<string, unknown> | null;
  try { root = object(JSON.parse(text)); } catch { return fail("This is not valid JSON."); }
  const plan = object(root?.plan), rawItems = object(root?.items);
  if (!root || !plan || !rawItems || !Array.isArray(plan.sources) || plan.sources.length < 1 || plan.sources.length > 10 || !Array.isArray(plan.slots) || !plan.slots.length || plan.slots.length > MAX_SLOTS) return fail("This file is not a supported Question Studio draft.");
  const source = object(plan.sources[0]);
  if (!source || source.id !== "source-1" || typeof source.text !== "string" || !source.text.trim() || source.text.length > 20000) return fail("The draft needs one valid source.");
  const sourceIds = new Set<string>();
  const sources: SourceDocument[] = plan.sources.map(raw => {
    const entry = object(raw);
    if (!entry || typeof entry.id !== "string" || !/^[A-Za-z0-9_-]{1,50}$/.test(entry.id) || sourceIds.has(entry.id) ||
      typeof entry.text !== "string" || !entry.text.trim() || entry.text.length > 20000 ||
      (entry.title !== undefined && (typeof entry.title !== "string" || entry.title.length > 200)) ||
      (entry.provenance !== undefined && !["teacher_provided","ai_generated","unknown"].includes(String(entry.provenance))) ||
      (entry.pdf_page != null && (!Number.isSafeInteger(entry.pdf_page) || (entry.pdf_page as number) < 1)) ||
      (entry.printed_page != null && (typeof entry.printed_page !== "string" || entry.printed_page.length > 100))) return fail("The draft has an invalid source document.");
    sourceIds.add(entry.id);
    return {id:entry.id,text:entry.text,...(typeof entry.title === "string" ? {title:entry.title} : {}),...(entry.provenance !== undefined ? {provenance:entry.provenance as SourceDocument["provenance"]} : {}),...(entry.pdf_page != null ? {pdf_page:entry.pdf_page as number} : {}),...(typeof entry.printed_page === "string" ? {printed_page:entry.printed_page} : {}),...(entry.library_reference !== undefined ? {library_reference:parseLibraryReference(entry.library_reference)} : {})};
  });
  if (sources.reduce((sum,entry)=>sum+entry.text.length,0) > 20000) return fail("The combined source documents are too long.");
  const targetMarks = typeof plan.total_marks === "boolean" || plan.total_marks === "" ? NaN : Number(plan.total_marks);
  if (!Number.isSafeInteger(targetMarks) || targetMarks < 1) return fail("The paper marks are invalid.");
  const ids = new Set<string>();
  const slots: Slot[] = plan.slots.map(entry => {
    const slot = object(entry);
    if (!slot || typeof slot.id !== "string" || !slot.id.trim() || ids.has(slot.id) || slot.source_id !== source.id || !["mcq","short_answer"].includes(String(slot.type)) || !BLOOM_LEVELS.includes(slot.bloom as Slot["bloom"])) return fail("This draft has an invalid question slot.");
    const marks = typeof slot.marks === "boolean" || slot.marks === "" ? NaN : Number(slot.marks);
    if (!Number.isSafeInteger(marks) || marks < 1 || marks > 10) return fail("A question has invalid marks.");
    const topics = Array.isArray(slot.topics) ? slot.topics : typeof slot.concept === "string" ? [slot.concept] : [];
    if (!topics.length || topics.length > 5 || topics.some(t => typeof t !== "string" || !t.trim() || t.length > 200) || new Set(topics.map(t => (t as string).normalize("NFKC").trim().toLocaleLowerCase())).size !== topics.length) return fail("A question has invalid topics.");
    const difficulty = slot.difficulty ?? "medium";
    if (!["easy","medium","hard"].includes(String(difficulty))) return fail("A question has invalid difficulty.");
    const format = slot.format ?? slot.type, skill = slot.skill ?? (slot.type === "mcq" ? "recall" : "explain"), style = slot.style ?? "direct";
    if (!FORMATS.includes(format as Slot["format"] & string) || formatType(format as NonNullable<Slot["format"]>) !== slot.type || !SKILLS.includes(skill as NonNullable<Slot["skill"]>) || !STYLES.includes(style as NonNullable<Slot["style"]>)) return fail("A question has an invalid format, skill or style.");
    const assigned = slot.source_ids;
    if (assigned !== undefined && (!Array.isArray(assigned) || !assigned.length || assigned.length > 10 || !assigned.includes("source-1") || assigned.some(id=>typeof id !== "string" || !sourceIds.has(id)) || new Set(assigned).size !== assigned.length)) return fail("A question has invalid assigned sources.");
    const sourceQuote = typeof slot.source_quote === "string" ? slot.source_quote : "";
    const sourceQuoteId=slot.source_quote_id ?? "source-1";
    if (typeof sourceQuoteId!=="string" || (Array.isArray(assigned) && !assigned.includes(sourceQuoteId)) || !sources.some(entry=>entry.id===sourceQuoteId)) return fail("A source excerpt has an invalid source.");
    if (sourceQuote && (sourceQuote.length > 1500 || !sources.some(entry=>entry.id===sourceQuoteId && entry.text.includes(sourceQuote)))) return fail("A source excerpt does not match the source text.");
    ids.add(slot.id);
    return {id:slot.id, type:slot.type as Slot["type"], format:format as Slot["format"],skill:skill as Slot["skill"],style:style as Slot["style"], marks, bloom:slot.bloom as Slot["bloom"], difficulty:difficulty as Slot["difficulty"], topics:topics as string[], source_quote:sourceQuote,source_quote_id:sourceQuoteId,...(Array.isArray(assigned) ? {source_ids:assigned as string[]} : {})};
  });
  if (!weightsMatchSlots(plan.bloom_weights,slots)) return fail("Bloom weights do not match the question plan.");
  if (slots.reduce((sum, slot) => sum + slot.marks,0) !== targetMarks) return fail("The question marks do not match the paper total.");
  if (Object.keys(rawItems).some(id => !ids.has(id))) return fail("This draft contains an unknown question.");
  const items: Record<string, Item> = {};
  for (const [id, raw] of Object.entries(rawItems)) {
    const item = object(raw), slot = slots.find(s => s.id === id)!;
    if (!item || typeof item.question !== "string" || typeof item.answer !== "string" || typeof item.quote !== "string" || !Number.isSafeInteger(item.version) || (item.version as number) < 1) return fail(`Question ${id} has invalid content or version.`);
    if (slot.type === "mcq" && (!Array.isArray(item.options) || item.options.length !== 4 || !item.options.every(v => typeof v === "string"))) return fail(`Question ${id} needs four options.`);
    if (slot.type === "short_answer" && item.options !== undefined) return fail(`Question ${id} has unexpected options.`);
    const clean: Item = {question:item.question,answer:item.answer,quote:item.quote,version:item.version as number};
    if (item.image !== undefined) { if (!validQuestionImage(item.image)) return fail(`Question ${id} has an invalid image reference.`); clean.image = item.image; }
    const assignedSources = slot.source_ids ? sources.filter(entry=>slot.source_ids!.includes(entry.id)) : sources;
    if (slot.type === "mcq") clean.options = item.options as string[];
    if (item.evidence !== undefined) {
      if (!Array.isArray(item.evidence) || item.evidence.length > 20 || item.evidence.some(entry => {
        const value = object(entry);
      return !value || typeof value.topic !== "string" || value.topic.length > 200 || typeof value.quote !== "string" || value.quote.length > 1500 || (value.source_id !== undefined && (typeof value.source_id !== "string" || !sourceIds.has(value.source_id)));
      })) return fail(`Question ${id} has invalid evidence.`);
      clean.evidence = item.evidence as Evidence[];
    }
    if (item.repair_metadata !== undefined) {
      try {clean.repair_metadata=parseRepairMetadata(item.repair_metadata,assignedSources,clean.evidence,clean);}
      catch {return fail(`Question ${id} has invalid evidence-repair metadata.`);}
    }
    if (item.marking_points !== undefined) {
      if (!Array.isArray(item.marking_points) || item.marking_points.length > 50 || item.marking_points.some(entry => {
        const value = object(entry);
        return !value || typeof value.criterion !== "string" || value.criterion.length > 1000 ||
          !["number","string"].includes(typeof value.marks) || String(value.marks).length > 30;
      })) return fail(`Question ${id} has invalid marking points.`);
      clean.marking_points = item.marking_points as MarkingPoint[];
    }
    if (item.teacher_approved === true) {
      if (item.approved_version !== item.version || typeof item.reviewer !== "string" || !item.reviewer.trim() || !item.question.trim() || !matchesFormat(slot.format ?? slot.type,item.question) || !item.answer.trim() || !item.quote.trim() || !assignedSources.some(entry=>entry.text.includes(item.quote as string)) || !validEvidenceAndMarks(clean,slot,assignedSources.length === 1 ? assignedSources[0].text : assignedSources) || (slot.type === "mcq" && (!clean.options!.every(o=>o.trim() && !forbiddenMcqOption(o)) || new Set(clean.options!.map(o=>o.trim().toLocaleLowerCase())).size !== 4 || !clean.options!.includes(item.answer)))) return fail(`Question ${id} has an invalid recorded review.`);
      clean.teacher_approved = true; clean.approved_version = clean.version; clean.reviewer = item.reviewer;
    } else if (item.teacher_approved !== undefined && item.teacher_approved !== false) return fail(`Question ${id} has an invalid review status.`);
    items[id] = clean;
  }
  const pdfPage = source.pdf_page, printedPage = source.printed_page;
  if (pdfPage != null && (!Number.isSafeInteger(pdfPage) || (pdfPage as number) < 1)) return fail("The PDF page reference is invalid.");
  if (printedPage != null && typeof printedPage !== "string") return fail("The printed page reference is invalid.");
  const sourcePage = pdfPage != null || printedPage != null ? {pdfPage:(pdfPage as number | null) ?? null, printedPage:(printedPage as string | null) ?? null} : null;
  const metadata = object(root.metadata);
  const context = (key:string) => typeof metadata?.[key] === "string" && (metadata[key] as string).length <= 100 ? metadata[key] as string : "";
  return {source:source.text,sources,sourcePage,topic:typeof metadata?.topic === "string" && metadata.topic.length <= 200 ? metadata.topic : "Untitled topic",subject:context("subject"),grade:context("grade"),board:context("board"),syllabusOutcomes:typeof metadata?.syllabusOutcomes === "string" && metadata.syllabusOutcomes.length <= 20000 ? metadata.syllabusOutcomes : "",slots,items,targetMarks};
}
