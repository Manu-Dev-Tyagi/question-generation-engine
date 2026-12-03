"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpen, Check, Download, GraduationCap, LoaderCircle, Plus, Sparkles, Upload } from "lucide-react";
import { bloomWeights, forbiddenMcqOption, reconcileSlots, sourceSuggestions, validateBlueprint, type Slot } from "../lib/blueprint";
import { parsePortalDraft, type Item } from "../lib/draft";
import { parseSourceChoices, type SourceChoice } from "../lib/source-import";
import { SourceLibrary } from "./components/SourceLibrary";

const initialSource = "Green plants make carbohydrates from carbon dioxide and water through photosynthesis, using sunlight and chlorophyll. Chlorophyll absorbs light energy. Carbon dioxide enters leaves through pores called stomata. Stomata can close to reduce water loss. Roots take up water from the soil.";
const withoutApproval = (item: Item): Item => {
  const { teacher_approved, approved_version, reviewer, ...rest } = item;
  void teacher_approved; void approved_version; void reviewer;
  return rest;
};
function valid(item: Item | undefined, source: string, slot: Slot) {
  if (!item || !item.question.trim() || !item.answer.trim() || !item.quote.trim() || !source.includes(item.quote)) return false;
  return slot.type !== "mcq" || (!!item.options && item.options.length === 4 && item.options.every(x=>x.trim() && !forbiddenMcqOption(x)) && new Set(item.options.map(x=>x.trim().toLocaleLowerCase())).size === 4 && item.options.includes(item.answer));
}

function cleanGeneratedItem(value: unknown, source: string, slot: Slot, version: number): Item {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("The local model returned an invalid draft.");
  const raw = value as Record<string, unknown>;
  if (typeof raw.question !== "string" || typeof raw.answer !== "string" || typeof raw.quote !== "string") throw new Error("The local model returned an invalid draft.");
  const item: Item = {question:raw.question,answer:raw.answer,quote:raw.quote,version};
  if (slot.type === "mcq") {
    if (!Array.isArray(raw.options) || raw.options.some(option=>typeof option!=="string")) throw new Error("The local model returned invalid options.");
    item.options = raw.options as string[];
  }
  if (!valid(item,source,slot)) throw new Error("The local model returned a draft that failed source or structure checks.");
  return item;
}

export default function Home() {
  const [source, setSource] = useState(initialSource), [topic, setTopic] = useState("Photosynthesis");
  const [mcqCount, setMcqCount] = useState(2), [shortCount, setShortCount] = useState(2), [targetMarks, setTargetMarks] = useState(6);
  const [slots, setSlots] = useState<Slot[]>([]), [items, setItems] = useState<Record<string,Item>>({});
  const [phase, setPhase] = useState<"setup"|"plan"|"draft">("setup"), [active, setActive] = useState(""), [reviewer, setReviewer] = useState("");
  const [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [modelAvailable, setModelAvailable] = useState(false), [feedback, setFeedback] = useState("");
  const [sourceChoices, setSourceChoices] = useState<SourceChoice[]>([]), [sourcePage, setSourcePage] = useState<{pdfPage:number|null;printedPage:string|null}|null>(null);
  const suggestions = useMemo(()=>sourceSuggestions(source),[source]);
  const errors = validateBlueprint(source,slots,targetMarks);
  if (slots.filter(slot=>slot.type==="mcq").length !== mcqCount || slots.filter(slot=>slot.type==="short_answer").length !== shortCount) errors.push("Question counts changed. Update the plan to match.");
  const total = slots.reduce((sum,slot)=>sum+slot.marks,0);
  const ready = slots.filter(slot=>valid(items[slot.id],source,slot)).length;
  const approved = slots.filter(slot=>valid(items[slot.id],source,slot) && items[slot.id]?.teacher_approved && items[slot.id]?.approved_version === items[slot.id]?.version).length;
  const selected = slots.find(slot=>slot.id===active), item = selected ? items[selected.id] : undefined;

  useEffect(()=>{
    let active = true;
    if (window.location.origin !== "http://localhost:3000") return;
    fetch("http://127.0.0.1:8765/health",{cache:"no-store",signal:AbortSignal.timeout(3000)})
      .then(r=>r.ok?r.json():null)
      .then(data=>{if(active)setModelAvailable(!!data && typeof data === "object" && (data as {available?:boolean}).available===true);})
      .catch(()=>{});
    return ()=>{active=false;};
  },[]);
  function editSource(value:string) {
    setSourcePage(null); setSource(value); setNotice("");
    setItems(previous=>Object.fromEntries(Object.entries(previous).map(([id,value])=>[id,withoutApproval(value)])));
  }
  function editSlot(id:string, patch:Partial<Slot>) {
    setSlots(previous=>previous.map(slot=>slot.id===id?{...slot,...patch,reason:undefined,suggested_marks:undefined}:slot));
    setItems(previous=>previous[id]?{...previous,[id]:withoutApproval(previous[id])}:previous);
    setNotice("");
  }
  function changeItem(id:string, patch:Partial<Item>) {
    setItems(previous=>{const current=previous[id]; if(!current)return previous; return {...previous,[id]:{...withoutApproval(current),...patch,version:current.version+1}};});
    setNotice("");
  }
  function makePlan() {
    try {
      const planned = reconcileSlots(slots,mcqCount,shortCount,sourceSuggestions(source));
      const kept = new Set(planned.map(slot=>slot.id));
      const removedDrafts = Object.keys(items).filter(id=>!kept.has(id));
      if (removedDrafts.length && !window.confirm(`This removes ${removedDrafts.length} question(s) from the draft. Download your work first if needed. Continue?`)) return;
      setItems(previous=>Object.fromEntries(Object.entries(previous).filter(([id])=>kept.has(id))));
      setSlots(planned); setActive(kept.has(active) ? active : planned[0].id); setPhase("plan"); setNotice("Review each suggested excerpt and edit the topics, marks and difficulty.");
    } catch(error) { setNotice(error instanceof Error ? error.message : "Could not create the plan."); }
  }
  function makeManual(slot:Slot) {
    setItems(previous=>({...previous,[slot.id]:{question:"",answer:"",quote:slot.source_quote,...(slot.type==="mcq"?{options:["","","",""]}:{}),version:1}}));
    setActive(slot.id); setPhase("draft");
  }
  async function generate(slot:Slot, instruction = "") {
    if (errors.length) { setNotice(errors.join(" ")); return; }
    if (!modelAvailable) { setNotice("The local AI engine is unavailable. You can add questions manually."); return; }
    setBusy(true); setNotice("");
    try {
      const current = items[slot.id];
      const previous = current ? {question:current.question,answer:current.answer,quote:current.quote,...(current.options ? {options:current.options} : {})} : null;
      const response = await fetch("http://127.0.0.1:8765/generate-slot",{method:"POST",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(90000),body:JSON.stringify({plan:paper().plan,slot_id:slot.id,...(instruction.trim() ? {feedback:instruction.trim()} : {}),...(previous ? {previous_item:previous} : {})})});
      const result = await response.json() as {item?:unknown;status?:string;error?:string};
      if (!response.ok || result.status !== "code_checked" || !result.item) throw new Error(result.error || "The local model did not return a structurally valid question.");
      const candidate = cleanGeneratedItem(result.item,source,slot,(items[slot.id]?.version || 0)+1);
      setItems(previousItems=>({...previousItems,[slot.id]:candidate}));
      setActive(slot.id); setPhase("draft"); setFeedback("");
    } catch(error) { setNotice(error instanceof Error ? error.message : "Generation failed."); }
    finally { setBusy(false); }
  }
  async function suggestWithLocalAi() {
    if (!modelAvailable) {setNotice("The local AI engine is unavailable. Edit the source excerpts manually.");return;}
    if (!source.trim() || !slots.length || total !== targetMarks) {setNotice("Set up the source, question counts and marks first.");return;}
    const types = (["mcq","short_answer"] as const).map(type=>({type,slots:slots.filter(slot=>slot.type===type)})).filter(group=>group.slots.length);
    if (types.some(group=>group.slots.some(slot=>slot.marks!==group.slots[0].marks))) {setNotice("Local suggestions need equal marks within each question type. Suggest first, then vary marks.");return;}
    if (Object.keys(items).length && !window.confirm("New suggestions change the plan and clear recorded reviews. Existing questions remain. Continue?")) return;
    setBusy(true); setNotice("");
    try {
      const request = {sources:[{id:"source-1",text:source}],type_specs:types.map(group=>({type:group.type,count:group.slots.length,marks:String(group.slots[0].marks)})),total_marks:String(targetMarks),bloom_weights:bloomWeights(slots)};
      const response = await fetch("http://127.0.0.1:8765/suggest",{method:"POST",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(240000),body:JSON.stringify({request})});
      const data = await response.json() as {plan?:{slots?:Array<Record<string,unknown>>};error?:string};
      const proposed = data.plan?.slots;
      if (!response.ok || !Array.isArray(proposed) || proposed.length!==slots.length) throw new Error(data.error || "The local model could not suggest a complete plan.");
      const next = slots.map((slot,index)=>{
        const suggestion = proposed[index];
        if (!suggestion || suggestion.type!==slot.type || suggestion.bloom!==slot.bloom || Number(suggestion.marks)!==slot.marks || suggestion.source_id!=="source-1" || !Array.isArray(suggestion.topics) || suggestion.topics.length<1 || suggestion.topics.length>5 || suggestion.topics.some(topic=>typeof topic!=="string" || !topic.trim() || topic.length>200) || new Set(suggestion.topics.map(topic=>(topic as string).normalize("NFKC").trim().toLocaleLowerCase())).size !== suggestion.topics.length || !["easy","medium","hard"].includes(String(suggestion.difficulty)) || typeof suggestion.source_quote!=="string" || !suggestion.source_quote.trim() || suggestion.source_quote.length>1500 || !source.includes(suggestion.source_quote)) throw new Error("The local suggestion did not match your requirements. Your plan was not changed.");
        return {...slot,topics:suggestion.topics as string[],difficulty:suggestion.difficulty as Slot["difficulty"],source_quote:suggestion.source_quote as string,reason:typeof suggestion.reason==="string"?suggestion.reason:undefined,suggested_marks:typeof suggestion.suggested_marks==="string"?suggestion.suggested_marks:undefined};
      });
      setSlots(next);setItems(previous=>Object.fromEntries(Object.entries(previous).map(([id,item])=>[id,withoutApproval(item)])));
      setNotice("Local AI suggestions are ready. Review every topic, source excerpt, mark and difficulty.");
    } catch(error) {setNotice(error instanceof Error ? error.message : "Local AI suggestion failed.");}
    finally {setBusy(false);}
  }
  async function generatePaper() {
    if (errors.length) {setNotice(errors.join(" "));return;}
    if (!modelAvailable) {setNotice("The local AI engine is unavailable. You can add questions manually.");return;}
    setBusy(true); setPhase("draft"); setNotice("");
    // One bounded request per missing slot. Preserve existing questions on failure.
    const additions: Record<string,Item> = {}; const failed: string[] = [];
    for (const slot of slots.filter(slot=>!items[slot.id])) {
      try {
        const response = await fetch("http://127.0.0.1:8765/generate-slot",{method:"POST",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(90000),body:JSON.stringify({plan:paper().plan,slot_id:slot.id})});
        const result = await response.json() as {item?:unknown;status?:string};
        if (!response.ok || result.status !== "code_checked" || !result.item) throw new Error("Generation failed");
        additions[slot.id] = cleanGeneratedItem(result.item,source,slot,1);
        setItems(previous=>({...previous,[slot.id]:additions[slot.id]}));
      } catch { failed.push(slot.id); }
    }
    setBusy(false);
    setNotice(failed.length ? `Some questions could not be generated (${failed.join(", ")}). Existing drafts were retained.` : "Draft ready for your review. Check every question and answer.");
  }
  function approve() {
    if (!selected || !item || !valid(item,source,selected)) {setNotice("Check the question, answer, options and source evidence first.");return;}
    if (!reviewer.trim()) {setNotice("Enter your name before recording review.");return;}
    setItems(previous=>({...previous,[selected.id]:{...previous[selected.id],teacher_approved:true,approved_version:previous[selected.id].version,reviewer:reviewer.trim()}}));
    setNotice("Review recorded for this version. Whole-paper review is still required.");
  }
  function paper() {
    return {plan:{total_marks:String(targetMarks),bloom_weights:bloomWeights(slots),sources:[{id:"source-1",text:source,...(sourcePage ? {pdf_page:sourcePage.pdfPage,printed_page:sourcePage.printedPage}: {})}],slots:slots.map(slot=>({...slot,marks:String(slot.marks),topics:slot.topics.map(topic=>topic.trim()),source_id:"source-1"}))},requirements:{total_marks:String(targetMarks),type_counts:Object.fromEntries(["mcq","short_answer"].map(type=>[type,slots.filter(slot=>slot.type===type).length]).filter(([,count])=>Number(count)>0)),bloom_weights:bloomWeights(slots)},items,metadata:{topic}};
  }
  function download() {
    if (errors.length) {setNotice(errors.join(" "));return;}
    const blob=new Blob([JSON.stringify(paper(),null,2)],{type:"application/json"}), url=URL.createObjectURL(blob), link=document.createElement("a");
    link.href=url; link.download="question-studio-draft.json"; link.click(); URL.revokeObjectURL(url);
  }
  async function openDraft(event:React.ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0]; event.target.value=""; if(!file)return;
    if(file.size>1_000_000){setNotice("Choose a draft under 1 MB.");return;}
    try {
      const imported=parsePortalDraft(await file.text());
      if(Object.keys(items).length && !window.confirm("Opening this draft replaces your current work. Continue?"))return;
      setSource(imported.source);setSourcePage(imported.sourcePage);setTopic(imported.topic);setSlots(imported.slots);setItems(imported.items);setTargetMarks(imported.targetMarks);
      setMcqCount(imported.slots.filter(s=>s.type==="mcq").length);setShortCount(imported.slots.filter(s=>s.type==="short_answer").length);
      setActive(imported.slots[0].id);setPhase("draft");setNotice("Draft opened. Recorded reviews are manual and whole-paper review is still required.");
    } catch(error){setNotice(error instanceof Error?error.message:"Could not open this draft.");}
  }
  async function openSource(event:React.ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0];event.target.value="";if(!file)return;
    if(file.size>1_000_000){setNotice("Choose a source file under 1 MB.");return;}
    try{setSourceChoices(parseSourceChoices(await file.text()));setNotice("Choose a passage and check it against the original PDF.");}catch(error){setNotice(error instanceof Error?error.message:"Could not open source.");}
  }
  function selectSource(content:string, pdfPage:number|null, printedPage:string|null) {
    if(source!==content && Object.keys(items).length && !window.confirm("Replace the source and clear recorded approvals?"))return;
    editSource(content); setSourcePage({pdfPage,printedPage}); setNotice("Passage selected. Check it against the original source.");
  }
  return <div className="shell">
    <aside className="sidebar"><div className="brand"><span className="brand-icon"><GraduationCap size={21}/></span><span>question<span className="brand-light">studio</span><small>TEACHER WORKSPACE</small></span></div><div className="side-label">WORKSPACE</div><div className="nav-active"><BookOpen size={17}/> Question builder</div><div className="side-bottom"><div className="side-help"><b>Teacher in control</b><p>Every question remains a draft until you review it.</p></div></div></aside>
    <main className="main"><header className="topbar"><div className="breadcrumbs">WORKSPACE / QUESTION BUILDER</div><span className="private">Private workspace</span></header><div className="content">
      <div className="heading"><div><div className="eyebrow">YOUR WORKSPACE / NEW PAPER</div><h1>Make questions <em>that matter.</em></h1><p>Set your requirements, review the plan, then build your draft.</p></div><div className="draft-actions"><label className="outline upload"><Upload size={16}/> Open draft<input aria-label="Open draft" type="file" accept=".json,application/json" disabled={busy} onChange={openDraft}/></label><button className="outline download" onClick={download} disabled={busy || !slots.length}><Download size={16}/> Download draft</button></div></div>
      <div className="steps"><div className={`step ${phase==="setup"?"current":""}`}><span>1</span><div><b>Source & requirements</b><small>Choose what to assess</small></div></div><div className="step-line"/><div className={`step ${phase==="plan"?"current":""}`}><span>2</span><div><b>Review the plan</b><small>Topics, marks & difficulty</small></div></div><div className="step-line"/><div className={`step ${phase==="draft"?"current":""}`}><span>3</span><div><b>Draft & review</b><small>Teacher approval</small></div></div></div>
      <div className="session-note">Work stays in this browser session. Download your draft before leaving or refreshing.</div>
      <div className="workgrid"><section className="left"><div className="panel source-panel"><div className="section-heading"><div><div className="section-kicker">THE FOUNDATION</div><h2>Your source material</h2><p>Use material you have permission to share.</p></div></div>
        <label className="field-label" htmlFor="topic">TOPIC LABEL</label><input id="topic" value={topic} disabled={busy} onChange={event=>setTopic(event.target.value)} />
        <SourceLibrary disabled={busy} onSelect={passage=>selectSource(passage.content,passage.pdf_page,passage.printed_page)}/>
        <label className="outline upload"><Upload size={16}/> Open extracted pages or search results<input aria-label="Open extracted source" type="file" accept=".json,application/json" disabled={busy} onChange={openSource}/></label>
        {sourceChoices.length>0 && <div className="source-choices"><p>Check each passage against the original PDF.</p>{sourceChoices.map((choice,index)=><button key={index} className="outline" disabled={busy} onClick={()=>selectSource(choice.content,choice.page,choice.printedPage)}>PDF page {choice.page ?? "unknown"}: {choice.content.slice(0,100)}…</button>)}</div>}
        <label className="field-label" htmlFor="source">SOURCE TEXT {sourcePage?.pdfPage ? `(PDF page ${sourcePage.pdfPage})` : ""}</label><textarea id="source" rows={7} value={source} disabled={busy} onChange={event=>editSource(event.target.value)}/>
        <p className="review-disclaimer">Check extraction and evidence against the original. Local AI drafting is unavailable unless a local model is set up; no paid provider is used by this workflow.</p>
      </div>
      <div className="panel blueprint"><div className="section-heading compact"><div><div className="section-kicker">PAPER REQUIREMENTS</div><h2>Choose your questions</h2><p>Set counts and the paper marks target before reviewing the plan.</p></div></div>
        <div className="requirements-grid"><label className="field-label">MULTIPLE CHOICE<input type="number" min="0" max="20" value={mcqCount} disabled={busy} onChange={event=>setMcqCount(Number(event.target.value))}/></label><label className="field-label">SHORT ANSWER<input type="number" min="0" max="20" value={shortCount} disabled={busy} onChange={event=>setShortCount(Number(event.target.value))}/></label><label className="field-label">TOTAL MARKS<input type="number" min="1" max="200" value={targetMarks} disabled={busy} onChange={event=>setTargetMarks(Number(event.target.value))}/></label></div>
        <button className="outline" disabled={busy || !source.trim()} onClick={makePlan}><Sparkles size={16}/> {slots.length ? "Update question plan" : "Create question plan"}</button>
        {slots.length>0 && <><div className="section-heading compact"><div><h2>Review your plan</h2><p>Suggestions are excerpts from the source, not AI judgements. Edit them or combine topics using semicolons.</p></div><span className="plan-count">{slots.length} QUESTIONS</span></div>
        <button className="outline" disabled={busy || !modelAvailable} onClick={suggestWithLocalAi}>Suggest topics with local AI</button>
        <div className="slot-list">{slots.map((slot,index)=><button key={slot.id} className={`slot-row ${active===slot.id?"selected":""}`} disabled={busy} onClick={()=>setActive(slot.id)}><span className="slot-num">{index+1}</span><span className="slot-text"><b>{slot.topics.filter(Boolean).join(" + ") || "Add a topic"}</b><small>{slot.type==="mcq"?"Multiple choice":"Short answer"} · {slot.difficulty} · {slot.marks} {slot.marks===1?"mark":"marks"}</small></span><span className="slot-status">{items[slot.id]?.teacher_approved && valid(items[slot.id],source,slot) ? "Reviewed":valid(items[slot.id],source,slot)?"Drafted":"To draft"}</span></button>)}</div>
        {selected && <div className="concept-edit"><label className="field-label" htmlFor="topics">QUESTION {slots.findIndex(s=>s.id===selected.id)+1} TOPICS <span>UP TO FIVE, SEPARATED BY SEMICOLONS</span></label><textarea id="topics" rows={3} value={selected.topics.join(";")} disabled={busy} onChange={event=>editSlot(selected.id,{topics:event.target.value.split(";")})}/><label className="field-label" htmlFor="plan-evidence">SOURCE EXCERPT FOR THIS QUESTION</label><textarea id="plan-evidence" rows={2} value={selected.source_quote} disabled={busy} onChange={event=>editSlot(selected.id,{source_quote:event.target.value})}/><p className="review-disclaimer">Copy an exact passage from the source; this identifies its location but does not prove support.</p>{selected.reason && <p>Suggestion: {selected.reason}</p>}{selected.suggested_marks && <p>Suggested marks: {selected.suggested_marks}. You decide whether to use them.</p>}<div className="requirements-grid"><label className="field-label">MARKS<input type="number" min="1" max="10" value={selected.marks} disabled={busy} onChange={event=>editSlot(selected.id,{marks:Number(event.target.value)})}/></label><label className="field-label">DIFFICULTY<select value={selected.difficulty} disabled={busy} onChange={event=>editSlot(selected.id,{difficulty:event.target.value as Slot["difficulty"]})}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label><label className="field-label">BLOOM LEVEL<select value={selected.bloom} disabled={busy} onChange={event=>editSlot(selected.id,{bloom:event.target.value as Slot["bloom"]})}><option value="remember">Remember</option><option value="understand">Understand</option><option value="apply">Apply</option><option value="analyze">Analyze</option><option value="evaluate">Evaluate</option></select></label></div></div>}
        <p className="review-info">Planned {total} / {targetMarks} marks. Difficulty and Bloom are teacher-selected estimates.</p>{errors.length>0 && <p className="warning">{errors.join(" ")}</p>}
        <div className="editor-actions"><button className="primary" disabled={busy || errors.length>0 || !modelAvailable} onClick={generatePaper}>Generate paper draft</button><button className="outline" disabled={busy || errors.length>0} onClick={()=>setPhase("draft")}>Continue to manual draft</button></div>
        {!modelAvailable && <p className="review-disclaimer">The local AI engine is unavailable. You can plan and draft manually; no external model calls will be made.</p>}</>}
      </div></section>
      <section className="right"><div className="panel progress"><div className="progress-header"><b>Your paper at a glance</b></div><div className="metrics"><div><strong>{ready}<span>/{slots.length}</span></strong><small>Drafted</small></div><div><strong>{approved}<span>/{slots.length}</span></strong><small>Reviewed</small></div><div><strong>{total}</strong><small>Planned marks</small></div></div><p>Review every question and answer before use.</p></div>
      <div className="panel editor"><div className="editor-top"><div><div className="section-kicker">YOUR QUESTION</div><h2>{selected ? `Question ${slots.findIndex(s=>s.id===selected.id)+1}` : "Create a plan first"}</h2>{selected && <p>{selected.type==="mcq"?"Multiple choice":"Short answer"} · {selected.difficulty} · {selected.marks} marks</p>}</div><span className="draft-badge">{item?.teacher_approved && selected && valid(item,source,selected)?"REVIEWED":"DRAFT"}</span></div>
      {selected && !item && <div className="empty"><h3>Start this question</h3><p>Add a question yourself or use AI if enabled.</p><button className="primary" disabled={busy || errors.length>0} onClick={()=>makeManual(selected)}><Plus size={17}/> Add manually</button>{" "}<button className="outline" disabled={busy || errors.length>0 || !modelAvailable} onClick={()=>generate(selected)}>{busy?<LoaderCircle size={16} className="spin"/>:<Sparkles size={16}/>} Generate with AI</button></div>}
      {selected && item && <div className="item-form"><label className="field-label">QUESTION<textarea rows={3} value={item.question} disabled={busy} onChange={event=>changeItem(selected.id,{question:event.target.value})}/></label>{item.options?.map((option,index)=><label className="field-label option" key={index}>OPTION {String.fromCharCode(65+index)}<input value={option} disabled={busy} onChange={event=>changeItem(selected.id,{options:item.options!.map((value,i)=>i===index?event.target.value:value)})}/></label>)}<label className="field-label">EXPECTED ANSWER<textarea rows={2} value={item.answer} disabled={busy} onChange={event=>changeItem(selected.id,{answer:event.target.value})}/></label><label className="field-label">SOURCE EVIDENCE<textarea rows={2} value={item.quote} disabled={busy} onChange={event=>changeItem(selected.id,{quote:event.target.value})}/></label>{!valid(item,source,selected) && <p className="warning">Check the question, answer, options and an exact quote from your source.</p>}
      <label className="field-label">AI REVISION INSTRUCTIONS<textarea rows={2} maxLength={1000} value={feedback} disabled={busy || !modelAvailable} onChange={event=>setFeedback(event.target.value)} placeholder="For example, combine both topics"/></label><div className="editor-actions"><button className="outline" disabled={busy || !modelAvailable || !feedback.trim()} onClick={()=>generate(selected,feedback)}>Revise with AI</button><button className="primary" disabled={busy} onClick={approve}><Check size={16}/> Record review</button></div><label className="field-label reviewer">REVIEWER NAME<input value={reviewer} disabled={busy} onChange={event=>setReviewer(event.target.value)}/></label></div>}
      </div><div className="tip"><span>✳</span><p><b>Teacher review matters.</b> Check source support, answer correctness, ambiguity and marks. These checks do not approve the whole paper.</p></div></section></div>
      {notice && <div role="status" className="notice">{notice}<button aria-label="Dismiss message" onClick={()=>setNotice("")}>×</button></div>}
      <footer><span>QUESTION STUDIO / TEACHER WORKSPACE</span><span>Designed for thoughtful assessment.</span></footer>
    </div></main></div>;
}
