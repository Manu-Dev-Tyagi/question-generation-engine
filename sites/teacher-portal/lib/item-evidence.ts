/** Structural checks only; exact quotation does not establish semantic support. */
import type { SourceDocument } from "./source-documents";
export type Evidence = {topic:string;quote:string;source_id?:string};
export type MarkingPoint = {criterion:string;marks:number|string};
const normalize = (value:string) => value.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu," ");

/** Convert a bounded decimal to integer millionths without floating point addition. */
function units(value:unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const text = String(value);
  if (!/^(?:0|[1-9]\d{0,2})(?:\.\d{1,6})?$/.test(text)) return null;
  const [whole, fraction=""] = text.split(".");
  const result = Number(whole) * 1000000 + Number(fraction.padEnd(6,"0"));
  return result > 0 ? result : null;
}

export function validateEvidenceAndMarks(item:Record<string,unknown>, source:string | SourceDocument[], topics:string[], total:number): string[] {
  const errors:string[] = [];
  const sources = typeof source === "string" ? [{id:"source-1",text:source}] : source;
  const evidence = item.evidence;
  const points = item.marking_points;
  const validTopics = new Set(topics.map(normalize));
  const foundTopics = new Set<string>();
  const seen = new Set<string>();
  if (!Array.isArray(evidence) || evidence.length < 1 || evidence.length > 20) errors.push("Provide 1 to 20 source evidence passages.");
  else {
    for (const entry of evidence) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {errors.push("Invalid evidence passage."); continue;}
      const {topic,quote,source_id} = entry as Record<string,unknown>;
      const doc = source_id === undefined && sources.length === 1 ? sources[0] : sources.find(s=>s.id===source_id);
      if (typeof topic !== "string" || !validTopics.has(normalize(topic)) || typeof quote !== "string" || !quote.trim() || quote.length > 1500 || !doc || !doc.text.includes(quote)) {errors.push("Each evidence passage must name an assigned topic and quote its assigned source exactly."); continue;}
      const key = normalize(topic) + "\u0000" + doc.id + "\u0000" + quote;
      if (seen.has(key)) errors.push("Duplicate evidence passage.");
      seen.add(key); foundTopics.add(normalize(topic));
    }
    if (topics.some(topic => !foundTopics.has(normalize(topic)))) errors.push("Each assigned topic needs a source passage.");
    if (typeof item.quote !== "string" || !evidence[0] || item.quote !== (evidence[0] as Evidence).quote) errors.push("The primary quote must match the first evidence passage.");
  }
  if (!Array.isArray(points) || points.length < 1 || points.length > 50) errors.push("Provide 1 to 50 marking points.");
  else {
    let sum = 0;
    const criteria = new Set<string>();
    for (const entry of points) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {errors.push("Invalid marking point."); continue;}
      const {criterion,marks} = entry as Record<string,unknown>;
      const value = units(marks);
      if (typeof criterion !== "string" || !criterion.trim() || criterion.length > 1000 || value === null) {errors.push("Each marking point needs a criterion and positive marks."); continue;}
      const key = normalize(criterion);
      if (criteria.has(key)) errors.push("Marking criteria must be distinct.");
      criteria.add(key);
      sum += value;
    }
    if (sum !== units(total)) errors.push("Marking points must sum exactly to the question marks.");
  }
  return [...new Set(errors)];
}

export type QuoteAliasRepair = {kind:"quote_alias";original_quote:string};

/**
 * Repair only a redundant top-level quote alias when it is the sole failure.
 * Both excerpts must be exact source text. This never repairs missing evidence,
 * topics, citations or marking points, and does not assert semantic support.
 */
export function repairQuoteAlias(item:Record<string,unknown>, source:string | SourceDocument[], topics:string[], total:number): {item:Record<string,unknown>;repair_metadata:QuoteAliasRepair | null} {
  const unchanged={item,repair_metadata:null};
  const errors=validateEvidenceAndMarks(item,source,topics,total);
  if (errors.length!==1 || errors[0]!=="The primary quote must match the first evidence passage.") return unchanged;
  const sources=typeof source==="string" ? [{id:"source-1",text:source}] : source;
  const original=item.quote;
  if (typeof original!=="string" || !original.trim() || original.length>1500) return unchanged;
  const first=Array.isArray(item.evidence) ? item.evidence[0] : null;
  if (!first || typeof first!=="object" || Array.isArray(first) || typeof first.quote!=="string") return unchanged;
  const doc=first.source_id===undefined && sources.length===1 ? sources[0] : sources.find(entry=>entry.id===first.source_id);
  if (!doc || !doc.text.includes(original) || !doc.text.includes(first.quote)) return unchanged;
  const candidate={...item,quote:first.quote};
  if (validateEvidenceAndMarks(candidate,source,topics,total).length) return unchanged;
  return {item:candidate,repair_metadata:{kind:"quote_alias",original_quote:original}};
}
