import type { Slot } from "./blueprint";
import type { Item } from "./draft";

const escapeHtml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

/** Student-only standalone HTML. Image bytes must be embedded PNG data, never remote URLs. */
export function formatStudentPaperHtml(title: string, slots: readonly Slot[], items: Record<string, Item>, imageData: Readonly<Record<string, string>>): string {
  const total = slots.reduce((sum,slot)=>sum+slot.marks,0);
  const questions = slots.map((slot,index)=>{
    const item=items[slot.id]; let figure="";
    if (item?.image) {
      const data=imageData[slot.id];
      if (!data || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new Error(`Question ${index+1} image is unavailable.`);
      figure=`<figure><img src="${data}" alt="${escapeHtml(item.image.alt)}">${item.image.caption ? `<figcaption>${escapeHtml(item.image.caption)}</figcaption>` : ""}</figure>`;
    }
    const options=item?.options?.length ? `<ol type="A">${item.options.map(option=>`<li>${escapeHtml(option || "[Option not added]")}</li>`).join("")}</ol>` : "";
    return `<section><h2>Question ${index+1} <span>(${slot.marks} ${slot.marks===1?"mark":"marks"})</span></h2><p>${escapeHtml(item?.question.trim() || "[Question not drafted]")}</p>${figure}${options}</section>`;
  }).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title.trim() || "Question paper")}</title><style>body{font:16px/1.6 system-ui,sans-serif;color:#172c28;max-width:850px;margin:3rem auto;padding:0 1.5rem}header{text-align:center;border-bottom:2px solid #274d39}h1{font-size:2rem}h2{font-size:1rem}h2 span{font-weight:normal}section{break-inside:avoid;margin:2rem 0}p,li{white-space:pre-wrap;overflow-wrap:anywhere}figure{margin:1rem 0}img{max-width:100%;max-height:500px;object-fit:contain}figcaption{font-size:.85rem;color:#526b5c}@media print{body{margin:0;max-width:none}section{break-inside:avoid}}</style></head><body><header><p>QUESTION PAPER · DRAFT</p><h1>${escapeHtml(title.trim() || "Untitled question paper")}</h1><p>${slots.length} questions · ${total} marks</p></header><p>Draft — teacher review required.</p>${questions}</body></html>`;
}
