/** Strict importer for the portal's fixed four-slot JSON format. */
export type Slot = { id: string; type: "mcq" | "short_answer"; bloom: "remember" | "understand"; marks: number; concept: string };
export type Item = { question: string; answer: string; quote: string; options?: string[]; version: number; teacher_approved?: boolean; approved_version?: number; reviewer?: string };
export type PortalDraft = { source: string; topic: string; slots: Slot[]; items: Record<string, Item> };

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function fail(message: string): never { throw new Error(message); }
function isNumber(value: unknown, expected: number): boolean {
  return (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) && Number(value) === expected;
}

export function parsePortalDraft(text: string): PortalDraft {
  let root: Record<string, unknown> | null;
  try { root = object(JSON.parse(text)); } catch { return fail("This is not valid JSON."); }
  const plan = object(root?.plan), itemsObject = object(root?.items);
  if (!root || !plan || !itemsObject || !Array.isArray(plan.sources) || plan.sources.length !== 1 || !Array.isArray(plan.slots) || plan.slots.length !== 4)
    return fail("This file is not a four-question Question Studio draft.");
  const source = object(plan.sources[0]);
  if (!source || source.id !== "source-1" || typeof source.text !== "string" || !source.text.trim() || source.text.length > 20000)
    return fail("The draft needs one valid source created by Question Studio.");
  const weights = object(plan.bloom_weights);
  if (!weights || !isNumber(plan.total_marks, 6) || !isNumber(weights.remember, 0.5) || !isNumber(weights.understand, 0.5) ||
      !isNumber(weights.apply, 0) || !isNumber(weights.analyze, 0) || !isNumber(weights.evaluate, 0) || Object.keys(weights).length !== 5)
    return fail("This draft uses a paper layout that the portal cannot edit yet.");
  const ids = ["q1", "q2", "q3", "q4"];
  const slots: Slot[] = plan.slots.map((entry, i) => {
    const slot = object(entry), isMcq = i < 2;
    if (!slot || slot.id !== ids[i] || slot.source_id !== source.id || slot.type !== (isMcq ? "mcq" : "short_answer") ||
        slot.bloom !== (isMcq ? "remember" : "understand") || !isNumber(slot.marks, isMcq ? 1 : 2) ||
        typeof slot.concept !== "string" || !slot.concept.trim() || slot.concept.length > 300)
      return fail("This draft uses question slots the portal cannot edit yet.");
    return { id: ids[i], type: isMcq ? "mcq" : "short_answer", bloom: isMcq ? "remember" : "understand", marks: isMcq ? 1 : 2, concept: slot.concept };
  });
  const normalized = slots.map(s => s.concept.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " "));
  if (new Set(normalized).size !== slots.length) return fail("Each question must have a different concept.");
  if (Object.keys(itemsObject).some(id => !ids.includes(id))) return fail("This draft contains an unknown question ID.");
  const items: Record<string, Item> = {};
  for (const [id, raw] of Object.entries(itemsObject)) {
    const item = object(raw), slot = slots.find(s => s.id === id)!;
    if (!item || typeof item.question !== "string" || typeof item.answer !== "string" || typeof item.quote !== "string" ||
        typeof item.version !== "number" || !Number.isSafeInteger(item.version) || item.version < 1)
      return fail(`Question ${id} has invalid content or version.`);
    if (slot.type === "mcq" && (!Array.isArray(item.options) || item.options.length !== 4 || !item.options.every(v => typeof v === "string")))
      return fail(`Question ${id} must have four text options.`);
    if (slot.type === "short_answer" && item.options !== undefined) return fail(`Question ${id} has unexpected options.`);
    const clean: Item = { question: item.question, answer: item.answer, quote: item.quote, version: item.version };
    if (slot.type === "mcq") clean.options = item.options as string[];
    if (item.teacher_approved === true) {
      if (item.approved_version !== item.version || typeof item.reviewer !== "string" || !item.reviewer.trim() ||
          !item.question.trim() || !item.answer.trim() || !item.quote.trim() || !source.text.includes(item.quote) ||
          (slot.type === "mcq" && (!clean.options!.every(o => o.trim()) || new Set(clean.options!.map(o => o.trim().toLowerCase())).size !== 4 || !clean.options!.includes(item.answer))))
        return fail(`Question ${id} has an invalid recorded review.`);
      clean.teacher_approved = true; clean.approved_version = item.version; clean.reviewer = item.reviewer;
    } else if (item.teacher_approved !== undefined && item.teacher_approved !== false) return fail(`Question ${id} has an invalid review status.`);
    items[id] = clean;
  }
  const metadata = object(root.metadata);
  const topic = typeof metadata?.topic === "string" && metadata.topic.length <= 200 ? metadata.topic : "Untitled topic";
  return { source: source.text, topic, slots, items };
}
