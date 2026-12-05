import type { Slot } from "./blueprint";
import type { Item } from "./draft";

/** Separate student questions from teacher answers; neither is marked approved. */
export function formatPaperText(topic:string, slots:Slot[], items:Record<string,Item>, kind:"student"|"answers"):string {
  if (!slots.length) throw new Error("Create a paper first.");
  const total=slots.reduce((sum,slot)=>sum+slot.marks,0);
  const lines=[`${topic.trim() || "Question paper"} — ${kind==="student" ? "Student draft" : "Answer key draft"}`,`${slots.length} questions · ${total} marks`,"Draft: teacher review required.",""];
  for (const [index,slot] of slots.entries()) {
    const item=items[slot.id];
    lines.push(`${index+1}. (${slot.marks} ${slot.marks===1?"mark":"marks"})`);
    if (kind==="student") {
      lines.push(item?.question?.trim() || "[Question not drafted]");
      if (item?.options) item.options.forEach((option,i)=>lines.push(`  ${String.fromCharCode(65+i)}. ${option}`));
    } else {
      lines.push(item?.answer?.trim() || "[Answer not drafted]");
      if (item?.marking_points?.length) for (const point of item.marking_points) lines.push(`  • ${point.criterion} — ${point.marks} marks`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
