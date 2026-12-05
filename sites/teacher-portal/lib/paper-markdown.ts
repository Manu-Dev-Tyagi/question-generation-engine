import type { Slot } from "./blueprint";
import type { Item } from "./draft";

/** Student-only Markdown; missing questions remain visible as placeholders. */
export function formatPaperMarkdown(title: string, slots: Slot[], items: Record<string, Item>): string {
  const total = slots.reduce((sum, slot) => sum + slot.marks, 0);
  const lines = [`# ${title.trim().replace(/\n/g, " ") || "Untitled question paper"}`, "", `**${slots.length} questions · ${total} marks**`, "", "> Draft — teacher review required.", ""];
  for (const [index, slot] of slots.entries()) {
    const item = items[slot.id];
    lines.push(`## Question ${index + 1} (${slot.marks} ${slot.marks === 1 ? "mark" : "marks"})`, "", item?.question.trim() || "[Question not drafted]", "");
    item?.options?.forEach((option, optionIndex) => lines.push(`${String.fromCharCode(65 + optionIndex)}. ${option || "[Option not added]"}`));
    if (item?.options?.length) lines.push("");
  }
  return lines.join("\n");
}
