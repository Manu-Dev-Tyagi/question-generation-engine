"use client";

import { useState } from "react";
import { useAuth } from "./AuthProvider";
import { IMAGE_BUCKET, MAX_IMAGE_BYTES, ownsQuestionImage } from "../../lib/question-image";
import { formatStudentPaperHtml } from "../../lib/paper-html";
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
  const {client, session} = useAuth();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const marks = slots.reduce((sum, slot) => sum + slot.marks, 0);
  const incomplete = slots.filter(slot => !items[slot.id]?.question.trim()).length;
  const hasImages = Object.values(items).some(item=>item.image);
  async function downloadStudentPaper() {
    setExportError(""); setExporting(true);
    try {
      const imageData: Record<string,string> = {};
      let totalImageBytes = 0;
      for (const [index, slot] of slots.entries()) {
        const image=items[slot.id]?.image;
        if (!image) continue;
        if (!client || !session || !ownsQuestionImage(image,session.user.id)) throw new Error(`Sign in as the image owner to export question ${index+1}.`);
        const {data,error}=await client.storage.from(IMAGE_BUCKET).download(image.path);
        if (error || !data || data.size > MAX_IMAGE_BYTES || data.type !== "image/png") throw new Error(`Could not load the image for question ${index+1}. No paper was downloaded.`);
        totalImageBytes += data.size;
        if (totalImageBytes > 20 * 1024 * 1024) throw new Error("The paper images exceed the 20 MB export limit. Use smaller figures.");
        const bytes=new Uint8Array(await data.arrayBuffer());
        const signature=[137,80,78,71,13,10,26,10];
        if (signature.some((value,i)=>bytes[i]!==value)) throw new Error(`The image for question ${index+1} is not a valid PNG.`);
        let binary=""; for (let offset=0;offset<bytes.length;offset+=8192) binary+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
        imageData[slot.id]=`data:image/png;base64,${btoa(binary)}`;
      }
      const html=formatStudentPaperHtml(title,slots,items,imageData);
      const blob=new Blob([html],{type:"text/html;charset=utf-8"});const url=URL.createObjectURL(blob);
      const link=document.createElement("a");link.href=url;link.download="student-paper-draft.html";link.click();URL.revokeObjectURL(url);
    } catch(error) {setExportError(error instanceof Error ? error.message : "Could not export the paper.");}
    finally {setExporting(false);}
  }
  function downloadMarkdown() {
    const blob = new Blob([formatPaperMarkdown(title, slots, items)], {type:"text/markdown;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = "student-paper-draft.md"; link.click(); URL.revokeObjectURL(url);
  }
  return <section className="paper-reading" aria-label="Question paper preview">
    <div className="reading-toolbar"><div><span className="section-kicker">PAPER PREVIEW</span><h2>Student paper</h2><p>Review the layout and questions before sharing.</p></div><div className="reading-actions"><button type="button" className="primary" disabled={exporting} onClick={()=>void downloadStudentPaper()}>{exporting ? "Preparing paper…" : "Download student paper"}</button><button type="button" className="outline" disabled={hasImages || exporting} onClick={downloadMarkdown}>Download Markdown</button><button type="button" className="outline" onClick={onClose}>Back to editing</button></div></div>
    <article className="paper-sheet"><header className="paper-sheet-header"><p>QUESTION PAPER · DRAFT</p><h1>{title.trim() || "Untitled question paper"}</h1><div><span>{slots.length} questions</span><span>{marks} marks</span></div></header>
      {exportError && <p className="warning" role="alert">{exportError}</p>}{hasImages && <p className="review-info">Download the student paper as a self-contained HTML file with its images. Markdown is available for text-only papers.</p>}<p className="paper-instructions">Teacher review required before use.{incomplete ? ` ${incomplete} question${incomplete === 1 ? " is" : "s are"} not drafted yet.` : ""}</p>
      <ol className="paper-reading-list">{slots.map(slot => { const item=items[slot.id]; return <li key={slot.id}><div className="paper-reading-question"><div className="paper-reading-text"><InlineMarkdown text={item?.question.trim() || "[Question not drafted]"}/></div><span>{slot.marks} {slot.marks === 1 ? "mark" : "marks"}</span></div>{item?.image && <QuestionImage image={item.image}/ >}{item?.options && <ol className="paper-reading-options" type="A">{item.options.map((option,index)=><li key={index}><InlineMarkdown text={option || "[Option not added]"}/></li>)}</ol>}</li>; })}</ol>
    </article>
  </section>;
}
