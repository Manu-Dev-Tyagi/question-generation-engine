"use client";

import { useMemo, useState } from "react";
import { BookOpen, Check, ChevronRight, ClipboardCheck, Download, FileText, GraduationCap, LoaderCircle, Plus, RefreshCw, ShieldCheck, Sparkles, Upload } from "lucide-react";
import { parsePortalDraft, type Item, type Slot } from "../lib/draft";
import { parseSourceChoices, type SourceChoice } from "../lib/source-import";
import { SourceLibrary } from "./components/SourceLibrary";
import type { MarkingScheme, QualityFinding, ReviewKind, SemanticFindings } from "../lib/assessment";

const initialSource = "Green plants make carbohydrates from carbon dioxide and water through photosynthesis, using sunlight and chlorophyll. Chlorophyll absorbs light energy. During photosynthesis, light energy is converted into chemical energy, water molecules are split, and carbon dioxide is reduced to carbohydrates. Carbon dioxide enters leaves through pores called stomata. Stomata can close to reduce water loss. Roots take up water from the soil. Excess carbohydrate can be stored as starch.";
const defaults: Slot[] = [
  {id:"q1", type:"mcq", bloom:"remember", marks:1, concept:"Role of chlorophyll in absorbing light energy"},
  {id:"q2", type:"mcq", bloom:"remember", marks:1, concept:"Entry of carbon dioxide through stomata"},
  {id:"q3", type:"short_answer", bloom:"understand", marks:2, concept:"Conversion of light energy into chemical energy"},
  {id:"q4", type:"short_answer", bloom:"understand", marks:2, concept:"How stomatal closure reduces water loss"},
];
function clearApproval(item: Item): Item { const {teacher_approved, approved_version, reviewer, ...rest} = item; void teacher_approved; void approved_version; void reviewer; return rest; }
function valid(item: Item | undefined, source: string, slot: Slot) {
  if (!item || !item.question.trim() || !item.answer.trim() || !item.quote.trim() || !source.includes(item.quote)) return false;
  if (slot.type === "mcq") return !!item.options && item.options.length === 4 && item.options.every(x => x.trim()) && new Set(item.options.map(x => x.trim().toLocaleLowerCase())).size === 4 && item.options.includes(item.answer);
  return true;
}
export default function Home() {
  const [source,setSource] = useState(initialSource), [topic,setTopic] = useState("Photosynthesis"), [slots,setSlots] = useState(defaults);
  const [items,setItems] = useState<Record<string,Item>>({}), [busy,setBusy] = useState<string | null>(null), [notice,setNotice] = useState(""), [authNeeded,setAuthNeeded] = useState(false);
  const [semantic,setSemantic] = useState<SemanticFindings | null>(null), [quality,setQuality] = useState<QualityFinding[] | null>(null), [marking,setMarking] = useState<MarkingScheme[] | null>(null);
  const [active,setActive] = useState("q1"), [reviewer,setReviewer] = useState("");
  const [sourceChoices,setSourceChoices] = useState<SourceChoice[]>([]);
  const [sourcePage,setSourcePage] = useState<{pdfPage: number | null; printedPage: string | null} | null>(null);
  const ready = slots.filter(s => valid(items[s.id],source,s)).length;
  const approved = slots.filter(s => valid(items[s.id],source,s) && items[s.id]?.teacher_approved && items[s.id]?.approved_version === items[s.id]?.version).length;
  const selected = slots.find(x=>x.id===active) || slots[0], item = items[selected.id];
  const sourceWords = useMemo(()=>source.trim() ? source.trim().split(/\s+/).length : 0,[source]);
  function clearReports() { setSemantic(null); setQuality(null); setMarking(null); }
  function editSource(value:string) { setSourcePage(null); clearReports(); setNotice(""); setSource(value); setItems(prev=>Object.fromEntries(Object.entries(prev).map(([k,v])=>[k,clearApproval(v)]))); }
  function editConcept(id:string,value:string) { clearReports(); setNotice(""); setSlots(prev=>prev.map(s=>s.id===id?{...s,concept:value}:s)); setItems(prev=>prev[id]?{...prev,[id]:clearApproval(prev[id])}:prev); }
  function changeItem(id:string, patch:Partial<Item>) { clearReports(); setNotice(""); setItems(prev=>{const current=prev[id]; if(!current)return prev; return {...prev,[id]:{...clearApproval(current),...patch,version:current.version+1}}}); }
  async function generate(slot:Slot) {
    if(!source.trim() || !slot.concept.trim()) { setNotice("Add source text and a concept before generating."); return; }
    setBusy(slot.id); setNotice(""); setAuthNeeded(false);
    try {
      const res=await fetch("/api/generate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({source,concept:slot.concept,type:slot.type,bloom:slot.bloom,marks:slot.marks})});
      const data=await res.json() as Omit<Item, "version"> & {error?: string}; if(!res.ok) { if (res.status === 401) setAuthNeeded(true); throw new Error(data.error || "Generation failed."); }
      clearReports(); setItems(prev=>({...prev,[slot.id]:{...data,version:(prev[slot.id]?.version || 0)+1}})); setActive(slot.id);
    } catch(e) { setNotice(e instanceof Error ? e.message : "Generation failed."); } finally { setBusy(null); }
  }
  function approve() { if(!item || !valid(item,source,selected)){setNotice("Check the question, answer, options and source evidence first.");return;} if(!reviewer.trim()){setNotice("Enter your name before recording review.");return;} setItems(p=>({...p,[selected.id]:{...p[selected.id],teacher_approved:true,approved_version:p[selected.id].version,reviewer:reviewer.trim()}})); setNotice("Review recorded for this version. A whole-paper review is still required."); }
  function paper() {
    return {plan:{total_marks:"6",bloom_weights:{remember:"0.5",understand:"0.5",apply:"0",analyze:"0",evaluate:"0"},sources:[{id:"source-1",text:source,...(sourcePage ? {pdf_page:sourcePage.pdfPage,printed_page:sourcePage.printedPage} : {})}],slots:slots.map(s=>({...s,marks:String(s.marks),source_id:"source-1"}))},items,metadata:{topic}};
  }
  function download() {
    const concepts = slots.map(s => s.concept.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " "));
    if (!source.trim() || concepts.some(c => !c) || new Set(concepts).size !== concepts.length) { setNotice("Add source text and a different concept for each question before downloading."); return; }
    const blob=new Blob([JSON.stringify(paper(),null,2)],{type:"application/json"}), url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url;a.download="question-studio-draft.json";a.click();URL.revokeObjectURL(url);
  }
  async function requestReview(kind: ReviewKind) {
    if (ready !== slots.length) { setNotice("Complete all questions and check their source evidence before requesting a review."); return; }
    setBusy(kind); setNotice(""); setAuthNeeded(false);
    if (kind === "semantic") setSemantic(null); else if (kind === "quality") setQuality(null); else setMarking(null);
    try {
      const res = await fetch("/api/assessment",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind,paper:paper()})});
      const data = await res.json() as {error?:string;findings?:SemanticFindings | QualityFinding[] | MarkingScheme[]};
      if (!res.ok) { if(res.status===401) setAuthNeeded(true); throw new Error(data.error || "Review failed."); }
      if (kind === "semantic") setSemantic(data.findings as SemanticFindings);
      else if (kind === "quality") setQuality(data.findings as QualityFinding[]);
      else setMarking(data.findings as MarkingScheme[]);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Review failed."); }
    finally { setBusy(null); }
  }
  async function openSource(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 1_000_000) { setNotice("Choose a source file under 1 MB."); return; }
    try {
      setSourceChoices(parseSourceChoices(await file.text()));
      setNotice("Choose a passage and check it against the original PDF before using it.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not open source file."); }
  }
  async function openDraft(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 1_000_000) { setNotice("This file is too large. Choose a draft under 1 MB."); return; }
    try {
      const imported = parsePortalDraft(await file.text());
      const hasWork = Object.keys(items).length > 0 || source !== initialSource || topic !== "Photosynthesis" || slots.some((s, i) => s.concept !== defaults[i].concept);
      if (hasWork && !window.confirm("Opening this draft replaces the work currently on screen. Download your current draft first if you want to keep it. Continue?")) return;
      clearReports(); setSourcePage(null); setSource(imported.source); setTopic(imported.topic); setSlots(imported.slots); setItems(imported.items);
      setActive("q1"); setReviewer(""); setAuthNeeded(false);
      setNotice("Draft opened locally. Recorded reviews are manual records and still require whole-paper review.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not open this draft."); }
  }
  return <div className="shell">
    <aside className="sidebar"><div className="brand"><span className="brand-icon"><GraduationCap size={21}/></span><span>question<span className="brand-light">studio</span><small>TEACHER WORKSPACE</small></span></div>
      <div className="side-label">WORKSPACE</div><div className="nav-active"><BookOpen size={17}/> Question builder <ChevronRight size={15} className="nav-arrow"/></div><div className="nav-item"><ClipboardCheck size={17}/> Teacher review in each draft</div>
      <div className="side-bottom"><div className="side-help"><ShieldCheck size={19}/><b>Teacher in control</b><p>Every question is a draft until you review it.</p></div><div className="side-version">PRIVATE WORKSPACE <span>POC 01</span></div></div>
    </aside>
    <main className="main"><header className="topbar"><div className="breadcrumbs">WORKSPACE <ChevronRight size={13}/> <span>QUESTION BUILDER</span></div><div className="top-right"><span className="private"><span/> Private workspace</span><span className="avatar">T</span></div></header>
      <div className="content"><div className="heading"><div><div className="eyebrow"><span/> YOUR WORKSPACE <span className="eyebrow-sep">/</span> NEW PAPER</div><h1>Make questions <em>that matter.</em></h1><p>Build a source-backed paper, one thoughtful question at a time.</p></div><div className="draft-actions"><label className={`outline upload ${busy ? "disabled" : ""}`}><Upload size={16}/> Open draft<input aria-label="Open draft" type="file" accept=".json,application/json" disabled={!!busy} onChange={openDraft}/></label><button className="outline download" onClick={download} disabled={!!busy}><Download size={16}/> Download draft</button></div></div>
        <div className="steps"><div className="step current"><span>1</span><div><b>Set the foundation</b><small>Source &amp; concepts</small></div></div><div className="step-line"/><div className="step"><span>2</span><div><b>Generate questions</b><small>Build your draft</small></div></div><div className="step-line"/><div className="step"><span>3</span><div><b>Teacher review</b><small>Refine &amp; approve</small></div></div></div>
        <div className="session-note">Work stays in this browser session. Download your draft before leaving or refreshing.</div><div className="workgrid"><section className="left"><div className="panel source-panel"><div className="section-heading"><div><div className="section-kicker">THE FOUNDATION</div><h2>Your source material</h2><p>Give your questions a reliable starting point.</p></div><span className="icon-box"><BookOpen size={20}/></span></div>
          <label className="field-label" htmlFor="topic">TOPIC <span>OPTIONAL LABEL</span></label><input id="topic" value={topic} onChange={e=>setTopic(e.target.value)} placeholder="e.g. Photosynthesis" />
          <SourceLibrary disabled={!!busy} onSelect={passage => { if (source !== passage.content && Object.keys(items).length && !window.confirm("Replace the current source and clear question approvals?")) return; editSource(passage.content); setSourcePage({pdfPage:passage.pdf_page,printedPage:passage.printed_page}); setNotice("Passage selected. Check it against the original source."); }}/>
          <div className="label-row"><label className="field-label" htmlFor="source">SOURCE TEXT</label><span>{sourceWords} words{sourcePage?.pdfPage ? ` · PDF page ${sourcePage.pdfPage}` : ""}</span></div><label className="outline upload"><Upload size={16}/> Open extracted pages or search results<input aria-label="Open extracted source" type="file" accept=".json,application/json" disabled={!!busy} onChange={openSource}/></label>{sourceChoices.length > 0 && <div className="source-choices"><p>Check the passage against its original PDF before choosing it. Choosing it replaces your current source and clears recorded approvals.</p>{sourceChoices.map((choice,index)=><button key={index} className="outline" disabled={!!busy} onClick={()=>{ if (source !== choice.content && Object.keys(items).length && !window.confirm("Replace the current source and clear question approvals?")) return; editSource(choice.content); setSourcePage({pdfPage:choice.page,printedPage:choice.printedPage}); setNotice("Passage selected. Verify its text, equations and printed page against the original PDF."); }} >PDF page {choice.page ?? "unknown"}{choice.printedPage ? ` · printed ${choice.printedPage}` : ""}: {choice.content.slice(0,100)}…</button>)}</div>}<textarea id="source" rows={7} value={source} disabled={!!busy} onChange={e=>editSource(e.target.value)} placeholder="Paste the material your questions should be based on…"/><div className="source-foot"><FileText size={15}/><span>Use material you have permission to share. Generation sends source text to Gemini and may incur charges depending on your account.</span></div></div>
          <div className="panel blueprint"><div className="section-heading compact"><div><div className="section-kicker">THE BLUEPRINT</div><h2>Question plan</h2><p>Give each question a different concept to explore.</p></div><span className="plan-count">4 QUESTIONS</span></div>
            <div className="slot-list">{slots.map((slot,i)=><button key={slot.id} className={`slot-row ${active===slot.id?"selected":""}`} disabled={!!busy} onClick={()=>setActive(slot.id)}><span className="slot-num">0{i+1}</span><span className="slot-text"><b>{slot.concept || "Add a concept"}</b><small>{slot.type === "mcq" ? "Multiple choice" : "Short answer"} <span>·</span> {slot.bloom} <span>·</span> {slot.marks} {slot.marks===1?"mark":"marks"}</small></span><span className={`slot-status ${valid(items[slot.id],source,slot)?"done":""}`}>{items[slot.id]?.teacher_approved && valid(items[slot.id],source,slot) ? "Reviewed" : valid(items[slot.id],source,slot) ? "Drafted" : "To draft"}</span><ChevronRight size={15}/></button>)}</div>
            <div className="concept-edit"><label className="field-label" htmlFor="concept">CONCEPT FOR QUESTION {slots.findIndex(s=>s.id===selected.id)+1}</label><input id="concept" value={selected.concept} disabled={!!busy} onChange={e=>editConcept(selected.id,e.target.value)} placeholder="Describe the concept to test"/></div>
          </div></section>
          <section className="right"><div className="panel progress"><div className="progress-header"><span className="mini-icon"><Sparkles size={17}/></span><div><b>Your paper at a glance</b><small>{topic || "Untitled topic"} · 6 marks</small></div></div><div className="metrics"><div><strong>{ready}<span>/4</span></strong><small>Drafted</small></div><div><strong>{approved}<span>/4</span></strong><small>Reviewed</small></div><div><strong>6</strong><small>Total marks</small></div></div><div className="progress-track"><span style={{width:`${approved*25}%`}}/></div><p>Review each question before using your paper.</p></div>
            <div className="panel editor"><div className="editor-top"><div><div className="section-kicker">YOUR QUESTION</div><h2>Question {slots.findIndex(s=>s.id===selected.id)+1}</h2><p>{selected.type === "mcq"?"Multiple choice":"Short answer"} · {selected.bloom} · {selected.marks} {selected.marks===1?"mark":"marks"}</p></div><span className="draft-badge">{item?.teacher_approved && valid(item,source,selected)?"REVIEWED":"DRAFT"}</span></div>
            {!item ? <div className="empty"><div className="empty-icon"><Sparkles size={23}/></div><h3>A fresh start.</h3><p>Generate a question for this concept, then make it your own.</p><button className="primary" onClick={()=>generate(selected)} disabled={!!busy}>{busy===selected.id?<LoaderCircle className="spin" size={16}/>:<Plus size={17}/>} Generate question</button></div> : <div className="item-form"><label className="field-label">QUESTION<textarea rows={3} disabled={!!busy} value={item.question} onChange={e=>changeItem(selected.id,{question:e.target.value})}/></label>{item.options?.map((option,i)=><label className="field-label option" key={i}>OPTION {String.fromCharCode(65+i)}<input disabled={!!busy} value={option} onChange={e=>changeItem(selected.id,{options:item.options!.map((v,j)=>j===i?e.target.value:v)})}/></label>)}<label className="field-label">EXPECTED ANSWER<textarea rows={2} disabled={!!busy} value={item.answer} onChange={e=>changeItem(selected.id,{answer:e.target.value})}/></label><label className="field-label">SOURCE EVIDENCE<textarea rows={2} disabled={!!busy} value={item.quote} onChange={e=>changeItem(selected.id,{quote:e.target.value})}/></label>{!valid(item,source,selected)&&<p className="warning">Check the evidence and answer against the current source and options.</p>}<div className="editor-actions"><button className="outline" onClick={()=>generate(selected)} disabled={!!busy}><RefreshCw size={15}/> Regenerate</button><button className="primary" onClick={approve} disabled={!!busy}><Check size={16}/> Record review</button></div><label className="field-label reviewer">REVIEWER NAME<input value={reviewer} onChange={e=>setReviewer(e.target.value)} placeholder="Your name"/></label></div>}
            </div><div className="tip"><span>✳</span><p><b>A little human judgment goes a long way.</b> Check accuracy, Bloom level, marks, overlap and source support before approving.</p></div></section></div>
        <section className="panel review-tools" aria-labelledby="review-tools-title"><div className="section-heading compact"><div><div className="section-kicker">TEACHER ASSIST</div><h2 id="review-tools-title">Review your paper</h2><p>Get a second look at coverage, question quality and marking. You make the final call.</p></div><span className="icon-box"><ClipboardCheck size={20}/></span></div>
          <p className="review-info">{ready===4 ? "All questions are structurally complete. These checks send the paper to Gemini and may incur charges." : `Complete all four questions to use these tools (${ready}/4 complete).`}</p>
          <div className="review-buttons"><button className="outline" onClick={()=>requestReview("semantic")} disabled={!!busy || ready!==4}>{busy==="semantic"?<LoaderCircle size={15} className="spin"/>:<Sparkles size={15}/>} Check overlap</button><button className="outline" onClick={()=>requestReview("quality")} disabled={!!busy || ready!==4}>{busy==="quality"?<LoaderCircle size={15} className="spin"/>:<ClipboardCheck size={15}/>} Review quality</button><button className="outline" onClick={()=>requestReview("marking")} disabled={!!busy || ready!==4}>{busy==="marking"?<LoaderCircle size={15} className="spin"/>:<FileText size={15}/>} Draft marking scheme</button></div>
          <p className="review-disclaimer">AI findings are advisory, may be wrong and never approve a question. Findings clear when the paper changes and are not saved in the draft file.</p>
          <div aria-live="polite" className="review-results">
            {semantic && <div className="result-block"><h3>Overlap and coverage</h3>{semantic.overlaps.length ? semantic.overlaps.map((entry,i)=><p key={i}><b>{entry.slot_ids.join(", ")}:</b> {entry.reason}</p>) : <p>No overlap flagged. This is not a guarantee.</p>}{semantic.uncovered_concepts.length>0 && <><h4>Potentially uncovered</h4><ul>{semantic.uncovered_concepts.map((entry,i)=><li key={i}>{entry.concept}</li>)}</ul></>}{semantic.notes.map((note,i)=><p key={i}>{note}</p>)}</div>}
            {quality && <div className="result-block"><h3>Question quality</h3>{quality.map(entry=><div className="quality-row" key={entry.slot_id}><b>{entry.slot_id.toUpperCase()}</b><div>{(["concept","bloom","marks"] as const).map(field=><p key={field}><span className={`verdict ${entry[field].verdict}`}>{field}: {entry[field].verdict}</span> {entry[field].reason}</p>)}</div></div>)}</div>}
            {marking && <div className="result-block"><h3>Draft marking scheme</h3>{marking.map(entry=><div className="quality-row" key={entry.slot_id}><b>{entry.slot_id.toUpperCase()}</b><ul>{entry.points.map((point,i)=><li key={i}>{point.criterion} <strong>({point.marks} {Number(point.marks)===1?"mark":"marks"})</strong></li>)}</ul></div>)}</div>}
          </div>
        </section>
        {notice && <div role="status" className="notice">{notice}{authNeeded && <> <a href="/signin-with-chatgpt?return_to=%2F" target="_top">Sign in</a> <span>Download any work first; sign-in reloads the page.</span></>}<button aria-label="Dismiss message" onClick={()=>{setNotice("");setAuthNeeded(false)}}>×</button></div>}
        <footer><span>QUESTION STUDIO <b> / </b> TEACHER WORKSPACE</span><span>Designed for thoughtful assessment.</span></footer>
      </div></main></div>;
}
