/** AI review is advisory and never grants teacher approval. */
export const REVIEW_DIMENSIONS = ["source", "correctness", "topics", "format", "skill", "style", "marks", "difficulty"] as const;
export type ReviewDimension = (typeof REVIEW_DIMENSIONS)[number];
export type SlotFinding = { dimension: ReviewDimension; verdict: "fits" | "concern" | "uncertain"; reason: string };
export type TopicFinding = {topic:string;verdict:"fits"|"concern"|"uncertain";reason:string};
const normalizeTopic = (topic:string) => topic.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu," ");

export function parseTopicFindings(value:unknown, topics:string[]):TopicFinding[] {
  if (!Array.isArray(value) || value.length !== topics.length) throw new Error("Incomplete topic review");
  const expected = new Map(topics.map(topic=>[normalizeTopic(topic),topic]));
  const seen = new Set<string>();
  return value.map(entry=>{
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Invalid topic review");
    const {topic,verdict,reason}=entry as Record<string,unknown>;
    if (typeof topic !== "string" || !expected.has(normalizeTopic(topic)) || seen.has(normalizeTopic(topic)) ||
        typeof verdict !== "string" || !["fits","concern","uncertain"].includes(verdict) ||
        typeof reason !== "string" || !reason.trim() || reason.length > 700) throw new Error("Invalid topic review");
    seen.add(normalizeTopic(topic));
    return {topic:expected.get(normalizeTopic(topic))!,verdict:verdict as TopicFinding["verdict"],reason:reason.trim()};
  });
}

export function parseSlotFindings(value: unknown): SlotFinding[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid review");
  const findings = (value as Record<string,unknown>).findings;
  if (!Array.isArray(findings) || findings.length !== REVIEW_DIMENSIONS.length) throw new Error("Incomplete review");
  const seen = new Set<string>();
  return findings.map(entry => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Invalid finding");
    const {dimension,verdict,reason} = entry as Record<string,unknown>;
    if (typeof dimension !== "string" || !REVIEW_DIMENSIONS.includes(dimension as ReviewDimension) || seen.has(dimension) ||
      typeof verdict !== "string" || !["fits","concern","uncertain"].includes(verdict) ||
      typeof reason !== "string" || !reason.trim() || reason.length > 700) throw new Error("Invalid finding");
    seen.add(dimension);
    return {dimension:dimension as ReviewDimension,verdict:verdict as SlotFinding["verdict"],reason:reason.trim()};
  });
}
