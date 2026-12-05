"use client";

import type { Evidence, Item, MarkingPoint, SourceDocument } from "../../lib/draft";
import type { Slot } from "../../lib/blueprint";

/** The teacher can edit evidence and marks; neither field grants approval. */
export function QuestionEvidenceEditor({ item, slot, sources, disabled, onChange }: {
  item: Item; slot: Slot; sources: SourceDocument[]; disabled: boolean; onChange: (patch: Partial<Item>) => void;
}) {
  const topics = slot.topics.map(topic => topic.trim()).filter(Boolean);
  const evidence = item.evidence;
  const points = item.marking_points;
  function setEvidence(next: Evidence[]) {
    onChange({ evidence: next, quote: next[0]?.quote ?? "" });
  }
  function setPoints(next: MarkingPoint[]) {
    onChange({ marking_points: next });
  }
  return <section aria-label="Source evidence and marking scheme">
    {item.repair_metadata?.kind === "quote_alias" && <div className="warning" role="status"><b>Evidence excerpt adjusted</b><p>The AI supplied a different primary excerpt from the same source. The first topic excerpt is now used as the primary quote; check both before approval.</p><p>Original AI excerpt: “{item.repair_metadata.original_quote}”</p></div>}
    {item.repair_metadata?.kind === "embedded_options" && <div className="warning" role="status"><b>Options separated for review</b><p>The AI put labelled choices in the question. They were separated without changing their wording; verify the choices and answer before approval.</p><details><summary>Show original AI draft</summary><p style={{whiteSpace:"pre-wrap"}}>{item.repair_metadata.original_question}</p><p>Original answer: {item.repair_metadata.original_answer}</p></details></div>}
    <details className="evidence-details">
    <summary><span>Source evidence &amp; marking scheme</span><small>Review before approving</small></summary>
    <h3>Evidence by topic</h3>
    <p className="review-disclaimer">Each excerpt must be copied exactly from its named source. A matching citation does not prove it supports the topic or every claim in the question and answer; check each one.</p>
    {evidence === undefined
      ? <><label className="field-label">SOURCE EVIDENCE<textarea rows={2} value={item.quote} disabled={disabled} onChange={event=>onChange({quote:event.target.value})}/></label>
        <button className="outline" type="button" disabled={disabled || !topics.length} onClick={()=>setEvidence([{topic:topics[0],source_id:sources[0]?.id,quote:item.quote}])}>Add topic evidence</button></>
      : <>{evidence.map((entry,index)=><div key={index}>
        <label className="field-label">TOPIC <select value={entry.topic} disabled={disabled} onChange={event=>setEvidence(evidence.map((value,i)=>i===index?{...value,topic:event.target.value}:value))}>
          {!topics.includes(entry.topic) && <option value={entry.topic}>{entry.topic || "Choose a topic"}</option>}
          {topics.map(topic=><option key={topic} value={topic}>{topic}</option>)}
        </select></label>
        <label className="field-label">SOURCE DOCUMENT <select value={entry.source_id ?? (sources.length === 1 ? sources[0].id : "")} disabled={disabled} onChange={event=>setEvidence(evidence.map((value,i)=>i===index?{...value,source_id:event.target.value}:value))}>
          {!entry.source_id && sources.length > 1 && <option value="">Choose a source</option>}
          {sources.map(doc=><option key={doc.id} value={doc.id}>{doc.title || doc.id}{doc.pdf_page ? ` — PDF page ${doc.pdf_page}` : ""}</option>)}
        </select></label>
        <label className="field-label">EXACT SOURCE EXCERPT<textarea rows={2} value={entry.quote} disabled={disabled} onChange={event=>setEvidence(evidence.map((value,i)=>i===index?{...value,quote:event.target.value}:value))}/></label>
        <button className="outline" type="button" disabled={disabled} onClick={()=>setEvidence(evidence.filter((_,i)=>i!==index))}>Remove excerpt</button>
      </div>)}
      <button className="outline" type="button" disabled={disabled || evidence.length >= 20 || !topics.length} onClick={()=>setEvidence([...evidence,{topic:topics.find(topic=>!evidence.some(value=>value.topic===topic)) ?? topics[0],source_id:sources.length===1?sources[0].id:undefined,quote:""}])}>Add excerpt</button></>}
    <h3>Marking scheme</h3>
    <p className="review-disclaimer">List the expected points and allocate marks totalling {slot.marks}. Check the quality of each point before approval.</p>
    {points === undefined
      ? <button className="outline" type="button" disabled={disabled} onClick={()=>setPoints([{criterion:"",marks:""}])}>Add marking scheme</button>
      : <>{points.map((entry,index)=><div key={index}>
        <label className="field-label">EXPECTED POINT<textarea rows={2} value={entry.criterion} disabled={disabled} onChange={event=>setPoints(points.map((value,i)=>i===index?{...value,criterion:event.target.value}:value))}/></label>
        <label className="field-label">MARKS<input type="number" min="0" step="0.5" value={entry.marks} disabled={disabled} onChange={event=>setPoints(points.map((value,i)=>i===index?{...value,marks:event.target.value}:value))}/></label>
        <button className="outline" type="button" disabled={disabled} onClick={()=>setPoints(points.filter((_,i)=>i!==index))}>Remove point</button>
      </div>)}
      <button className="outline" type="button" disabled={disabled || points.length >= 50} onClick={()=>setPoints([...points,{criterion:"",marks:""}])}>Add point</button></>}
    </details>
  </section>;
}
