"use client";

import type { Slot } from "../../lib/blueprint";
import type { Item } from "../../lib/draft";
import { formatPaperMarkdown } from "../../lib/paper-markdown";
import { QuestionImage } from "./QuestionImage";

type Props = { title: string; slots: Slot[]; items: Record<string, Item>; onClose: () => void };

/** Render common inline Markdown without interpreting HTML or executing links. */
function InlineMarkdown({ text }: { text: string }) {
  return <>{text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*")) return <em key={index}>{part.slice(1, -1)}</em>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>;
    return part;
  })}</>;
}

/** Render teacher content without HTML injection; this preview never implies approval. */
export function PaperReadingView({ title, slots, items, onClose }: Props) {
  const marks = slots.reduce((sum, slot) => sum + slot.marks, 0);
  const incomplete = slots.filter(slot => !items[slot.id]?.question.trim()).length;
  const hasImages = Object.values(items).some(item=>item.image);
  function downloadMarkdown() {
    const blob = new Blob([formatPaperMarkdown(title, slots, items)], {type:"text/markdown;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = "student-paper-draft.md"; link.click(); URL.revokeObjectURL(url);
  }
  return <section className="paper-reading" aria-label="Question paper preview">
    <div className="reading-toolbar"><div><span className="section-kicker">PAPER PREVIEW</span><h2>Student paper</h2><p>Review the layout and questions before sharing.</p></div><div className="reading-actions"><button type="button" className="outline" disabled={hasImages} onClick={downloadMarkdown}>Download Markdown</button><button type="button" className="outline" onClick={onClose}>Back to editing</button></div></div>
    <article className="paper-sheet"><header className="paper-sheet-header"><p>QUESTION PAPER · DRAFT</p><h1>{title.trim() || "Untitled question paper"}</h1><div><span>{slots.length} questions</span><span>{marks} marks</span></div></header>
      {hasImages && <p className="warning">Markdown export is unavailable while this paper contains private images. Review the images in this preview.</p>}<p className="paper-instructions">Teacher review required before use.{incomplete ? ` ${incomplete} question${incomplete === 1 ? " is" : "s are"} not drafted yet.` : ""}</p>
      <ol className="paper-reading-list">{slots.map(slot => { const item=items[slot.id]; return <li key={slot.id}><div className="paper-reading-question"><div className="paper-reading-text"><InlineMarkdown text={item?.question.trim() || "[Question not drafted]"}/></div><span>{slot.marks} {slot.marks === 1 ? "mark" : "marks"}</span></div>{item?.image && <QuestionImage image={item.image}/ >}{item?.options && <ol className="paper-reading-options" type="A">{item.options.map((option,index)=><li key={index}><InlineMarkdown text={option || "[Option not added]"}/></li>)}</ol>}</li>; })}</ol>
    </article>
  </section>;
}
