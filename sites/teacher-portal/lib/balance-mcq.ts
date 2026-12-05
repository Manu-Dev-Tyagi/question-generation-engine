import type { Item, Slot } from "./draft";

/** Reordering is restricted to plain, unreviewed MCQs with no option-order references. */
function safelyReorderable(slot: Slot, item: Item): boolean {
  if (slot.type !== "mcq" || (slot.format && slot.format !== "mcq") || item.teacher_approved || item.repair_metadata || !Array.isArray(item.options) || item.options.length !== 4 || !item.options.includes(item.answer)) return false;
  const text = [item.question, item.answer, ...item.options, ...(item.marking_points ?? []).map(point => point.criterion)].join(" ");
  return !/\b(?:options?|choices?|alternatives?|statements?|above|below|following|first|second|third|fourth|former|latter|both|all|none|respectively)\b|\([a-d1-4]\)|\b[a-d][.)]\s|\b[a-d]\s+(?:and|or)\s+[a-d]\b|\b[1-4]\s+(?:and|or)\s+[1-4]\b/iu.test(text);
}

/** Preserve question and answer text; skip anything whose meaning might depend on order. */
export function balanceMcqOptions(slots: readonly Slot[], items: Record<string, Item>): { items: Record<string, Item>; changed: number } {
  const counts = [0, 0, 0, 0];
  for (const slot of slots) {
    const item = items[slot.id];
    if (slot.type !== "mcq" || !item?.options || item.options.length !== 4) continue;
    const position = item.options.indexOf(item.answer);
    if (position >= 0) counts[position]++;
  }
  const result = { ...items }; let changed = 0;
  for (const slot of slots) {
    const item = result[slot.id];
    if (!item || !safelyReorderable(slot, item)) continue;
    const options = [...item.options!], current = options.indexOf(item.answer);
    const target = counts.indexOf(Math.min(...counts));
    if (counts[current] <= counts[target] + 1) continue;
    [options[current], options[target]] = [options[target], options[current]];
    counts[current]--; counts[target]++;
    const { teacher_approved, approved_version, reviewer, ...unreviewed } = item;
    void teacher_approved; void approved_version; void reviewer;
    result[slot.id] = { ...unreviewed, options, version: item.version + 1 };
    changed++;
  }
  return { items: result, changed };
}
