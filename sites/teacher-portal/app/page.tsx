"use client";
import { CloudPapers } from "./components/CloudPapers";

import { useEffect, useState } from "react";
import { z } from "zod";
import { BookOpen, Check, Download, GraduationCap, LoaderCircle, Plus, Sparkles, Upload } from "lucide-react";
import { bloomWeights, forbiddenMcqOption, reconcileFormats, sourceSelectionPatch, sourceSuggestions, validateBlueprint, matchesFormat, FORMATS, FORMAT_LABELS, SKILLS, STYLES, formatType, type QuestionFormat, type Slot } from "../lib/blueprint";
import { parsePortalDraft, parseRepairMetadata, validEvidenceAndMarks, questionOverlapHints, type Item, type SourceDocument } from "../lib/draft";
import { inspectPaperQuality, plannedTopicCoverage } from "../lib/paper-quality";
import { retryInvalidMcq } from "../lib/generation-retry";
import { balanceMcqOptions } from "../lib/balance-mcq";
import { parseSourceChoices, type SourceChoice } from "../lib/source-import";
import { SourceLibrary } from "./components/SourceLibrary";
import { QuestionEvidenceEditor } from "./components/QuestionEvidenceEditor";
import { PaperComparison } from "./components/PaperComparison";
import { PaperReadingView } from "./components/PaperReadingView";
import { QuestionDrawer } from "./components/QuestionDrawer";
import { QuestionImage } from "./components/QuestionImage";
import { QuestionImageEditor } from "./components/QuestionImageEditor";
import { PaperPreflight } from "./components/PaperPreflight";
import { inspectPaperPreflight } from "../lib/paper-preflight";
import { inspectSyllabusCoverage, parseSyllabusOutcomes } from "../lib/syllabus-coverage";
import { formatPaperText } from "../lib/paper-export";
import { useAuth } from "./components/AuthProvider";

const initialSource = "Green plants make carbohydrates from carbon dioxide and water through photosynthesis, using sunlight and chlorophyll. Chlorophyll absorbs light energy. Carbon dioxide enters leaves through pores called stomata. Stomata can close to reduce water loss. Roots take up water from the soil.";
const slotSchema = z.object({id:z.string().min(1).max(50),type:z.enum(["mcq","short_answer"]),marks:z.number().finite(),bloom:z.enum(["remember","understand","apply","analyze","evaluate"]),difficulty:z.enum(["easy","medium","hard"]),format:z.enum(FORMATS).optional(),skill:z.enum(SKILLS).optional(),style:z.enum(STYLES).optional(),topics:z.array(z.string().max(200)).max(5),source_quote:z.string().max(1500),source_quote_id:z.string().max(50).optional(),source_ids:z.array(z.string().max(50)).min(1).max(10).optional(),reason:z.string().max(500).optional(),suggested_marks:z.string().max(20).optional()});
const itemSchema = z.object({image:z.object({path:z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.png$/i),alt:z.string().trim().min(1).max(500),caption:z.string().max(500)}).optional(),question:z.string().max(20000),answer:z.string().max(20000),quote:z.string().max(20000),evidence:z.array(z.object({topic:z.string().max(200),quote:z.string().max(1500),source_id:z.string().max(80).optional()})).max(20).optional(),marking_points:z.array(z.object({criterion:z.string().max(1000),marks:z.union([z.string().max(30),z.number().finite()])})).max(50).optional(),repair_metadata:z.discriminatedUnion("kind",[z.object({kind:z.literal("quote_alias"),original_quote:z.string().min(1).max(1500)}),z.object({kind:z.literal("embedded_options"),original_question:z.string().min(1).max(20000),original_answer:z.string().min(1).max(20000)})]).optional(),options:z.array(z.string().max(20000)).max(4).optional(),version:z.number().int().positive(),teacher_approved:z.boolean().optional(),approved_version:z.number().int().positive().optional(),reviewer:z.string().max(200).optional()});
const provenanceSchema = z.enum(["teacher_provided","ai_generated","unknown"]);
const libraryRefSchema=z.object({source_id:z.string().uuid(),chunk_id:z.string().uuid(),source_url:z.string().url().max(2000).refine(value=>{try{const url=new URL(value);return url.protocol==="https:"&&!url.username&&!url.password;}catch{return false;}}).nullable(),declared_provenance:z.enum(["teacher_provided","web_extracted","ai_generated","unknown"])});
const extraSourceSchema = z.object({provenance:provenanceSchema.optional(),id:z.string().regex(/^[A-Za-z0-9_-]{1,50}$/),text:z.string().max(20000),title:z.string().max(200).optional(),pdf_page:z.number().int().positive().nullable().optional(),printed_page:z.string().max(100).nullable().optional(),library_reference:libraryRefSchema.optional()});
const savedSchema = z.object({sourceProvenance:provenanceSchema.optional(),sourceTitle:z.string().max(200).optional(),sourceLibraryReference:libraryRefSchema.nullable().optional(),source:z.string().max(20000),extraSources:z.array(extraSourceSchema).max(9).optional(),topic:z.string().max(200),subject:z.string().max(100).optional(),grade:z.string().max(100).optional(),board:z.string().max(100).optional(),syllabusOutcomes:z.string().max(20000).optional(),mcqCount:z.number().finite(),shortCount:z.number().finite(),formatCounts:z.record(z.number().int().min(0).max(20)).optional(),targetMarks:z.number().finite(),slots:z.array(slotSchema).max(20),items:z.record(itemSchema),phase:z.enum(["setup","plan","draft"]),active:z.string().max(50),reviewer:z.string().max(200),sourcePage:z.object({pdfPage:z.number().int().positive().nullable(),printedPage:z.string().max(200).nullable()}).nullable()});
const withoutApproval = (item: Item, clearRepair = false): Item => {
  const { teacher_approved, approved_version, reviewer, repair_metadata, ...rest } = item;
  void teacher_approved; void approved_version; void reviewer;
  return {...rest,...(!clearRepair && repair_metadata ? {repair_metadata} : {})};
};
function valid(item: Item | undefined, source: string, slot: Slot, extraSources: SourceDocument[] = []) {
  const documents = [{id:"source-1",text:source},...extraSources].filter(doc=>!slot.source_ids || slot.source_ids.includes(doc.id));
  if (!item || !item.question.trim() || !item.answer.trim() || !item.quote.trim() || !(item.evidence ? documents.some(doc=>doc.text.includes(item.quote)) : source.includes(item.quote)) || !validEvidenceAndMarks(item,slot,documents.length === 1 ? documents[0].text : documents) || !matchesFormat(slot.format ?? slot.type,item.question)) return false;
  if (item.repair_metadata) {try {parseRepairMetadata(item.repair_metadata,documents,item.evidence,item);} catch {return false;}}
  return slot.type !== "mcq" || (!!item.options && item.options.length === 4 && item.options.every(x=>x.trim() && !forbiddenMcqOption(x)) && new Set(item.options.map(x=>x.trim().toLocaleLowerCase())).size === 4 && item.options.includes(item.answer));
}

function cleanGeneratedItem(value: unknown, source: string, slot: Slot, version: number, extraSources: SourceDocument[] = []): Item {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("AI returned an invalid draft.");
  const raw = value as Record<string, unknown>;
  if (typeof raw.question !== "string" || typeof raw.answer !== "string" || typeof raw.quote !== "string") throw new Error("AI returned an invalid draft.");
  const item: Item = {question:raw.question,answer:raw.answer,quote:raw.quote,version};
  if (!Array.isArray(raw.evidence) || !Array.isArray(raw.marking_points)) throw new Error("AI did not return topic evidence and a marking scheme.");
  const parsed = itemSchema.safeParse({...item,evidence:raw.evidence,marking_points:raw.marking_points,...(raw.repair_metadata !== undefined ? {repair_metadata:raw.repair_metadata} : {})});
  if (!parsed.success) throw new Error("AI returned invalid evidence or marking points.");
  item.evidence = parsed.data.evidence;
  item.marking_points = parsed.data.marking_points;
  if (slot.type === "mcq") {
    if (!Array.isArray(raw.options) || raw.options.some(option=>typeof option!=="string")) throw new Error("AI returned invalid options.");
    item.options = raw.options as string[];
  }
  if (parsed.data.repair_metadata) item.repair_metadata = parseRepairMetadata(parsed.data.repair_metadata,[{id:"source-1",text:source},...extraSources].filter(doc=>!slot.source_ids || slot.source_ids.includes(doc.id)),item.evidence,item);
  if (!valid(item,source,slot,extraSources)) throw new Error("The draft failed source or structure checks. Try again.");
  return item;
}

export default function Home() {
  const { client, session, loading: authLoading, error: authError, openAuth, signOut } = useAuth();
  const signedIn = !!session;
  const autosaveKey = `question-studio-workspace-v2:${session?.user.id ?? "guest"}`;
  const [source, setSource] = useState(""), [topic, setTopic] = useState("");
  const [extraSources, setExtraSources] = useState<SourceDocument[]>([]);
  const [sourceProvenance, setSourceProvenance] = useState<NonNullable<SourceDocument["provenance"]>>("unknown");
  const [sourceTitle,setSourceTitle]=useState("Primary source");
  const [sourceLibraryReference,setSourceLibraryReference]=useState<NonNullable<SourceDocument["library_reference"]>|null>(null);
  const [syllabusOutcomes, setSyllabusOutcomes] = useState("");
  const [subject, setSubject] = useState(""), [grade, setGrade] = useState(""), [board, setBoard] = useState("");
  const [mcqCount, setMcqCount] = useState(2), [shortCount, setShortCount] = useState(2), [targetMarks, setTargetMarks] = useState(6);
  const [extraCounts, setExtraCounts] = useState<Partial<Record<QuestionFormat,number>>>({});
  const [advisory, setAdvisory] = useState<{dimension:string;verdict:string;reason:string}[]>([]);
  const [advisoryId, setAdvisoryId] = useState("");
  const [appendSource, setAppendSource] = useState(false);
  const [slots, setSlots] = useState<Slot[]>([]), [items, setItems] = useState<Record<string,Item>>({});
  const [phase, setPhase] = useState<"setup"|"plan"|"draft">("setup"), [active, setActive] = useState(""), [reviewer, setReviewer] = useState("");
  const [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [modelAvailable, setModelAvailable] = useState(false), [feedback, setFeedback] = useState("");
  const [generationProgress, setGenerationProgress] = useState("");
  const [showPaperPreview, setShowPaperPreview] = useState(false);
  const [showPreflight, setShowPreflight] = useState(false);
  const [drawer, setDrawer] = useState<"plan" | "draft" | null>(null);
  const [cloudReset, setCloudReset] = useState(0);
  const [storageReady, setStorageReady] = useState(false), [storageFailed, setStorageFailed] = useState(false);
  const [storageOwner, setStorageOwner] = useState<string | null>(null);
  const [sourceChoices, setSourceChoices] = useState<SourceChoice[]>([]), [sourcePage, setSourcePage] = useState<{pdfPage:number|null;printedPage:string|null}|null>(null);
  const documents: SourceDocument[] = [{id:"source-1",title:sourceTitle,text:source,provenance:sourceProvenance,...(sourceLibraryReference ? {library_reference:sourceLibraryReference} : {}),...(sourcePage ? {pdf_page:sourcePage.pdfPage,printed_page:sourcePage.printedPage} : {})},...extraSources];
  const documentsFor = (slot:Slot) => documents.filter(doc=>!slot.source_ids || slot.source_ids.includes(doc.id));
  const sourcePayload = (slot:Slot) => { const selected = documentsFor(slot); return {sources:selected.map(({id,title,text})=>({id,title,text})),source_id:"source-1",source_ids:selected.map(doc=>doc.id)}; };
  const errors = validateBlueprint(source,slots,targetMarks,documents);
  if (extraSources.some(doc=>!doc.text.trim()) || documents.reduce((sum,doc)=>sum+doc.text.length,0)>20000) errors.push("Complete the source documents; use at most 20,000 characters in total.");
  const counts: Partial<Record<QuestionFormat,number>> = {...extraCounts,mcq:mcqCount,short_answer:shortCount};
  const questionCount = FORMATS.reduce((sum,format)=>sum+(counts[format] ?? 0),0);
  const sourceCount = documents.filter(doc=>doc.text.trim()).length;
  if (FORMATS.some(format=>slots.filter(slot=>(slot.format ?? slot.type)===format).length !== (counts[format] ?? 0))) errors.push("Question counts changed. Update the plan to match.");
  const total = slots.reduce((sum,slot)=>sum+slot.marks,0);
  const ready = slots.filter(slot=>valid(items[slot.id],source,slot,extraSources)).length;
  const approved = slots.filter(slot=>valid(items[slot.id],source,slot,extraSources) && items[slot.id]?.teacher_approved && items[slot.id]?.approved_version === items[slot.id]?.version).length;
  const selected = slots.find(slot=>slot.id===active), item = selected ? items[selected.id] : undefined;
  const overlapHints = selected ? questionOverlapHints(slots,items,selected.id) : [];
  let syllabusCoverage: ReturnType<typeof inspectSyllabusCoverage> | null = null;
  let syllabusError = "";
  try { syllabusCoverage = inspectSyllabusCoverage(parseSyllabusOutcomes(syllabusOutcomes), slots, items); }
  catch (error) { syllabusError = error instanceof Error ? error.message : "Check syllabus outcomes."; }
  const qualityFindings = inspectPaperQuality(slots, items);
  const topicCoverage = plannedTopicCoverage(slots, items);
  const paperOverlapHints = slots.flatMap((slot, index) => questionOverlapHints(slots.slice(0,index+1), items, slot.id).map(hint => `Question ${index+1}: ${hint}`));

  function existingQuestions(currentId: string, drafts: Record<string,Item>) {
    return slots.filter(slot=>slot.id !== currentId && drafts[slot.id]?.question.trim()).map(slot=>({
      question:drafts[slot.id].question.slice(0,1000), answer:drafts[slot.id].answer.slice(0,1500), quote:drafts[slot.id].quote.slice(0,1500), source_id:drafts[slot.id].evidence?.[0]?.source_id ?? "source-1", topics:slot.topics.map(topic=>topic.trim().slice(0,80)).filter(Boolean).slice(0,3),
    }));
  }

  useEffect(()=>{
    if (authLoading) return;
    const clearWorkspace = () => {
      setSource("");setSourceProvenance("unknown");setSourceTitle("Primary source");setSourceLibraryReference(null);setExtraSources([]);setTopic("");setSyllabusOutcomes("");setSubject("");setGrade("");setBoard("");setMcqCount(2);setShortCount(2);setExtraCounts({});setTargetMarks(6);
      setSlots([]);setItems({});setPhase("setup");setActive("");setReviewer("");setSourcePage(null);
      setFeedback("");setSourceChoices([]);setGenerationProgress("");setDrawer(null);
    };
    // Restore browser storage when the authenticated account changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStorageReady(false);
    setAdvisory([]);setAdvisoryId("");setSourceChoices([]);setFeedback("");setAppendSource(false);setNotice("");
    try {
      const raw = localStorage.getItem(autosaveKey);
      if (raw) {
        const data = savedSchema.parse(JSON.parse(raw));
        const ids = new Set(data.slots.map(slot=>slot.id));
        if (ids.size !== data.slots.length || Object.keys(data.items).some(id=>!ids.has(id))) throw new Error("Invalid saved draft");
        const restored = Object.fromEntries(Object.entries(data.items).map(([id,value])=>{
          const slot = data.slots.find(entry=>entry.id===id)!;
          if (value.repair_metadata) parseRepairMetadata(value.repair_metadata,[{id:"source-1",text:data.source},...(data.extraSources ?? [])].filter(doc=>!slot.source_ids || slot.source_ids.includes(doc.id)),value.evidence,value);
          const reviewed = value.teacher_approved && value.approved_version===value.version && value.reviewer?.trim() && valid(value,data.source,slot,data.extraSources ?? []);
          return [id,reviewed ? value : withoutApproval(value)];
        }));
        setSource(data.source);setSourceProvenance(data.sourceProvenance ?? "unknown");setSourceTitle(data.sourceTitle ?? "Primary source");setSourceLibraryReference(data.sourceLibraryReference ?? null);setExtraSources(data.extraSources ?? []);setTopic(data.topic);setSubject(data.subject ?? "");setGrade(data.grade ?? "");setBoard(data.board ?? "");setSyllabusOutcomes(data.syllabusOutcomes ?? "");setMcqCount(data.mcqCount);setShortCount(data.shortCount);setExtraCounts(data.formatCounts ?? {});setTargetMarks(data.targetMarks);
        setSlots(data.slots);setItems(restored);setPhase(data.phase);setActive(data.active);setReviewer(data.reviewer);setSourcePage(data.sourcePage);
        setNotice("Restored your last saved work from this browser.");
      } else {
        clearWorkspace();
      }
      setStorageFailed(false);
    } catch {
      // Never show another account's draft or overwrite a malformed stored draft.
      clearWorkspace();setStorageFailed(true);setStorageOwner(autosaveKey);
      setNotice("Saved work could not be restored; autosave is paused to preserve it.");
      return;
    }
    setStorageOwner(autosaveKey);setStorageReady(true);
  },[authLoading, autosaveKey]);
  useEffect(()=>{
    if (!storageReady || storageOwner !== autosaveKey) return;
    const timer = window.setTimeout(()=>{
      try {
        const workspace = {source,sourceProvenance,sourceTitle,sourceLibraryReference,extraSources,topic,subject,grade,board,syllabusOutcomes,mcqCount,shortCount,formatCounts:extraCounts,targetMarks,slots,items,phase,active,reviewer,sourcePage};
        savedSchema.parse(workspace);
        localStorage.setItem(autosaveKey,JSON.stringify(workspace));setStorageFailed(false);
      } catch { setStorageFailed(true); }
    },500);
    return ()=>window.clearTimeout(timer);
  },[storageReady,storageOwner,autosaveKey,source,sourceProvenance,sourceTitle,sourceLibraryReference,extraSources,topic,subject,grade,board,syllabusOutcomes,mcqCount,shortCount,extraCounts,targetMarks,slots,items,phase,active,reviewer,sourcePage]);

  useEffect(()=>{
    let active = true;
    if (!session) return;
    fetch("/api/model-status",{cache:"no-store",headers:{Authorization:`Bearer ${session.access_token}`},signal:AbortSignal.timeout(8000)})
      .then(r=>r.ok?r.json():null)
      .then(data=>{if(active && data && typeof data === "object") { const status=data as {available?:boolean;signedIn?:boolean}; setModelAvailable(status.available===true && status.signedIn===true); }})
      .catch(()=>{});
    return ()=>{active=false;};
  },[session]);
  async function authHeaders(): Promise<Record<string,string>> {
    if (!client) throw new Error("Sign in to use AI drafting.");
    const {data, error} = await client.auth.getSession();
    if (error || !data.session?.access_token) throw new Error("Your session has expired. Please sign in again.");
    return {"Content-Type":"application/json",Authorization:`Bearer ${data.session.access_token}`};
  }
  function editSource(value:string) {
    setSourcePage(null); setSourceProvenance("unknown"); setSourceTitle("Primary source");setSourceLibraryReference(null);setSource(value); setNotice("");setAdvisory([]);
    setItems(previous=>Object.fromEntries(Object.entries(previous).map(([id,value])=>[id,withoutApproval(value,true)])));
  }
  function loadExample() {
    if (source.trim() && source!==initialSource && !window.confirm("Replace your current material with the example?")) return;
    editSource(initialSource);setTopic("Photosynthesis");editContext("subject","Science");editContext("grade","10");
  }
  function editExtraSources(next:SourceDocument[]) {
    next=next.map(doc=>{const previous=extraSources.find(item=>item.id===doc.id);if(previous && previous.text!==doc.text){const {library_reference,...changed}=doc;void library_reference;return {...changed,provenance:"unknown"};}return doc;});
    setExtraSources(next);setNotice("");setAdvisory([]);setAdvisoryId("");
    const ids = new Set(["source-1",...next.map(doc=>doc.id)]);
    setSlots(previous=>previous.map(slot=>({...slot,
      ...(slot.source_ids ? {source_ids:slot.source_ids.filter(id=>ids.has(id))} : {}),
      ...(slot.source_quote_id && !ids.has(slot.source_quote_id) ? {source_quote_id:"source-1",source_quote:""} : {})})));
    setItems(previous=>Object.fromEntries(Object.entries(previous).map(([id,value])=>{
      const clean = withoutApproval(value,true);
      // Evidence in old one-source drafts was necessarily from the primary source.
      return [id,{...clean,...(clean.evidence && extraSources.length===0 ? {evidence:clean.evidence.map(entry=>({...entry,source_id:entry.source_id ?? "source-1"}))} : {})}];
    })));
  }
  function addSource(content = "", pdfPage:number|null = null, printedPage:string|null = null) {
    if (extraSources.length >= 9) {setNotice("A paper can use at most 10 source documents.");return;}
    if (documents.reduce((sum,doc)=>sum+doc.text.length,0)+content.length>20000) {setNotice("The source documents are too long (maximum 20,000 characters total).");return;}
    const id = `source-${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
    editExtraSources([...extraSources,{id,title:pdfPage ? `PDF page ${pdfPage}` : `Source ${extraSources.length+2}`,text:content,...(pdfPage ? {pdf_page:pdfPage} : {}),...(printedPage ? {printed_page:printedPage} : {})}]);
    setNotice("Source added separately. Review its title and text.");
  }
  function editContext(field:"subject"|"grade"|"board", value:string) {
    if (field==="subject") setSubject(value); else if (field==="grade") setGrade(value); else setBoard(value);
    setAdvisory([]);setItems(previous=>Object.fromEntries(Object.entries(previous).map(([id,item])=>[id,withoutApproval(item)])));
  }
  function changeCounts(format:QuestionFormat, value:number) {
    const defaultMarks = FORMATS.reduce((sum,key)=>sum+(counts[key] ?? 0)*(formatType(key)==="mcq"?1:2),0);
    if (targetMarks===defaultMarks) setTargetMarks(defaultMarks + (value-(counts[format] ?? 0))*(formatType(format)==="mcq"?1:2));
    if (format==="mcq") setMcqCount(value); else if (format==="short_answer") setShortCount(value); else setExtraCounts(previous=>({...previous,[format]:value}));
  }
  function changeSlotFormat(slot:Slot, format:QuestionFormat) {
    const old=slot.format ?? slot.type, newType=formatType(format);
    if (old===format) return;
    if (items[slot.id] && newType!==slot.type && !window.confirm("Changing the answer format removes this question draft. Continue?")) return;
    const next={...counts,[old]:(counts[old] ?? 0)-1,[format]:(counts[format] ?? 0)+1};
    setMcqCount(next.mcq ?? 0);setShortCount(next.short_answer ?? 0);setExtraCounts(Object.fromEntries(FORMATS.filter(f=>f!=="mcq" && f!=="short_answer").map(f=>[f,next[f] ?? 0])));
    if (newType!==slot.type) setItems(previous=>Object.fromEntries(Object.entries(previous).filter(([id])=>id!==slot.id)));
    editSlot(slot.id,{format,type:newType});
  }
  function toggleSyllabusOutcome(slot: Slot, label: string) {
    const normalize = (value:string) => value.normalize("NFKC").trim().replace(/\s+/gu," ").toLocaleLowerCase();
    const selected = slot.topics.some(topic=>normalize(topic)===normalize(label));
    const next = selected ? slot.topics.filter(topic=>normalize(topic)!==normalize(label)) : [...slot.topics.filter(topic=>topic.trim()),label];
    if (next.length > 5) { setNotice("Each question can have up to five topics."); return; }
    editSlot(slot.id,{topics:next});
  }
  function editSlot(id:string, patch:Partial<Slot>) {
    setAdvisory([]);
    setSlots(previous=>previous.map(slot=>slot.id===id?{...slot,...patch,reason:undefined,suggested_marks:undefined}:slot));
    setItems(previous=>previous[id]?{...previous,[id]:withoutApproval(previous[id],true)}:previous);
    setNotice("");
  }
  function changeItem(id:string, patch:Partial<Item>) {
    setAdvisory([]);
    setItems(previous=>{const current=previous[id]; if(!current)return previous; const changesEvidence=["question","answer","options","quote","evidence","image"].some(key=>Object.prototype.hasOwnProperty.call(patch,key)); return {...previous,[id]:{...withoutApproval(current,changesEvidence),...patch,version:current.version+1}};});
    setNotice("");
  }
  function makePlan() {
    try {
      const planned = reconcileFormats(slots,counts,sourceSuggestions(source));
      const kept = new Set(planned.map(slot=>slot.id));
      const removedDrafts = Object.keys(items).filter(id=>!kept.has(id));
      if (removedDrafts.length && !window.confirm(`This removes ${removedDrafts.length} question(s) from the draft. Download your work first if needed. Continue?`)) return;
      setItems(previous=>Object.fromEntries(Object.entries(previous).filter(([id])=>kept.has(id))));
      setSlots(planned); setActive(kept.has(active) ? active : planned[0].id); setPhase("plan"); setAdvisory([]);setAdvisoryId("");setNotice("Review each suggested excerpt and edit the topics, marks and difficulty.");
    } catch(error) { setNotice(error instanceof Error ? error.message : "Could not create the plan."); }
  }
  function makeManual(slot:Slot) {
    setItems(previous=>({...previous,[slot.id]:{question:"",answer:"",quote:slot.source_quote,...(slot.type==="mcq"?{options:["","","",""]}:{}),version:1}}));
    setActive(slot.id); setPhase("draft"); setDrawer("draft");
  }
  async function readGeneration(response: Response, onProgress: (message: string) => void) {
    if (!response.body || !response.headers.get("content-type")?.includes("application/x-ndjson")) {
      return { status: response.status, body: await response.json() as Record<string, unknown> };
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line) continue;
          const event = JSON.parse(line) as { type: string; message?: string; status?: number; body?: Record<string, unknown> };
          if (event.type === "progress" && event.message) onProgress(event.message);
          if (event.type === "result" && event.status && event.body) return { status: event.status, body: event.body };
        }
        if (done) throw new Error("The generation stream ended before the question was ready. Please retry.");
      }
    } finally { reader.releaseLock(); }
  }
  async function generate(slot:Slot, instruction = "") {
    if (errors.length) { setNotice(errors.join(" ")); return; }
    if (!signedIn || !modelAvailable) { setNotice("Sign in and check AI availability before generating."); return; }
    if (items[slot.id]?.teacher_approved && !window.confirm("Regenerating replaces the reviewed question and clears its review. Continue?")) return;
    setBusy(true); setNotice("");
    try {
      const current = items[slot.id];
      const previous = current ? {question:current.question,answer:current.answer,quote:current.quote,...(current.evidence ? {evidence:current.evidence} : {}),...(current.marking_points ? {marking_points:current.marking_points} : {}),...(current.options ? {options:current.options} : {})} : null;
      const { body: result, status } = await retryInvalidMcq(async retry => {
        const response = await fetch("/api/generate",{method:"POST",headers:{...await authHeaders(),Accept:"application/x-ndjson"},signal:AbortSignal.timeout(130000),body:JSON.stringify({source,...sourcePayload(slot),subject,grade,board,topics:slot.topics,type:slot.type,format:slot.format ?? slot.type,skill:slot.skill ?? (slot.type==="mcq"?"recall":"explain"),style:slot.style ?? "direct",bloom:slot.bloom,difficulty:slot.difficulty,marks:slot.marks,existing_questions:existingQuestions(slot.id,items),retry_invalid_options:retry,...(instruction.trim() ? {feedback:instruction.trim()} : {}),...(previous ? {previous_item:previous} : {})})});
        return readGeneration(response, setGenerationProgress);
      }, () => setGenerationProgress("Checking options and retrying once"));
      if (status >= 400) throw new Error(typeof result.error === "string" ? result.error : "AI could not generate this question.");
      const candidate = cleanGeneratedItem(result,source,slot,(items[slot.id]?.version || 0)+1,extraSources);
      if (current?.image) candidate.image = current.image;
      setItems(previousItems=>({...previousItems,[slot.id]:candidate}));
      setActive(slot.id); setPhase("draft"); setFeedback("");setAdvisory([]);
    } catch(error) { setNotice(error instanceof Error ? error.message : "Generation failed."); }
    finally { setBusy(false); setGenerationProgress(""); }
  }
  async function suggestWithLocalAi() {
    if (!signedIn || !modelAvailable) {setNotice("Sign in and check AI availability before requesting suggestions.");return;}
    if (!source.trim() || !slots.length || total !== targetMarks) {setNotice("Set up the source, question counts and marks first.");return;}
    if (Object.keys(items).length && !window.confirm("New suggestions change the plan and clear recorded reviews. Existing questions remain. Continue?")) return;
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/suggest",{method:"POST",headers:await authHeaders(),signal:AbortSignal.timeout(620000),body:JSON.stringify({sources:documents.map(({id,title,text})=>({id,title,text})),source_id:"source-1",topic,subject,grade,board,slots:slots.map(slot=>({id:slot.id,type:slot.type,format:slot.format,skill:slot.skill,style:slot.style,marks:slot.marks,bloom:slot.bloom,source_ids:documentsFor(slot).map(doc=>doc.id)}))})});
      const data = await response.json() as {suggestions?:Array<Record<string,unknown>>;error?:string};
      const proposed = data.suggestions;
      if (!response.ok || !Array.isArray(proposed) || proposed.length!==slots.length) throw new Error(data.error || "AI could not suggest a complete plan.");
      const next = slots.map((slot,index)=>{
        const suggestion = proposed[index];
        const sourceId=typeof suggestion?.source_id==="string" ? suggestion.source_id : "source-1";
        if (!suggestion || suggestion.id!==slot.id || !Array.isArray(suggestion.topics) || suggestion.topics.length<1 || suggestion.topics.length>5 || suggestion.topics.some(topic=>typeof topic!=="string" || !topic.trim() || topic.length>200) || new Set(suggestion.topics.map(topic=>(topic as string).normalize("NFKC").trim().toLocaleLowerCase())).size !== suggestion.topics.length || !["easy","medium","hard"].includes(String(suggestion.difficulty)) || typeof suggestion.source_quote!=="string" || !suggestion.source_quote.trim() || suggestion.source_quote.length>1500 || !documentsFor(slot).some(doc=>doc.id===sourceId && doc.text.includes(suggestion.source_quote as string))) throw new Error("The suggestion did not match your requirements. Your plan was not changed.");
        return {...slot,topics:suggestion.topics as string[],difficulty:suggestion.difficulty as Slot["difficulty"],source_quote:suggestion.source_quote as string,source_quote_id:sourceId,reason:typeof suggestion.reason==="string"?suggestion.reason:undefined,suggested_marks:typeof suggestion.suggested_marks==="string"?suggestion.suggested_marks:undefined};
      });
      setSlots(next);setAdvisory([]);setAdvisoryId("");setItems(previous=>Object.fromEntries(Object.entries(previous).map(([id,item])=>[id,withoutApproval(item)])));
      setNotice("AI suggestions are ready. Review every topic, source excerpt, mark and difficulty.");
    } catch(error) {setNotice(error instanceof Error ? error.message : "AI suggestion failed.");}
    finally {setBusy(false);}
  }
  async function checkWithAi(slot:Slot, draft:Item) {
    setBusy(true);setAdvisory([]);setNotice("");
    try {
      const response=await fetch("/api/evaluate-slot",{method:"POST",headers:await authHeaders(),signal:AbortSignal.timeout(130000),body:JSON.stringify({source,...sourcePayload(slot),subject,grade,board,topics:slot.topics,type:slot.type,format:slot.format ?? slot.type,skill:slot.skill ?? (slot.type==="mcq"?"recall":"explain"),style:slot.style ?? "direct",bloom:slot.bloom,difficulty:slot.difficulty,marks:slot.marks,item:{question:draft.question,answer:draft.answer,quote:draft.quote,...(draft.evidence?{evidence:draft.evidence}:{}),...(draft.marking_points?{marking_points:draft.marking_points}:{}),...(draft.options?{options:draft.options}:{})}})});
      const data=await response.json() as {findings?:{dimension:string;verdict:string;reason:string}[];topic_findings?:{topic:string;verdict:string;reason:string}[];claim_findings?:{claim:string;verdict:string;reason:string;source_id?:string;quote?:string}[];error?:string};
      if(!response.ok || !Array.isArray(data.findings)) throw new Error(data.error || "AI review was unavailable.");
      setAdvisory([...data.findings,...(data.topic_findings ?? []).map(finding=>({dimension:`Topic: ${finding.topic}`,verdict:finding.verdict,reason:finding.reason})),...(data.claim_findings ?? []).map(finding=>({dimension:`Claim: ${finding.claim}`,verdict:finding.verdict,reason:`${finding.reason}${finding.quote ? ` — ${documents.find(doc=>doc.id===finding.source_id)?.title || finding.source_id}: “${finding.quote}”` : ""}`}))]);setAdvisoryId(slot.id);setNotice("AI feedback is advisory. Please check the question and answer yourself.");
    } catch(error) {setNotice(error instanceof Error?error.message:"AI review failed.");} finally {setBusy(false);}
  }
  async function generatePaper() {
    if (errors.length) {setNotice(errors.join(" "));return;}
    if (!signedIn || !modelAvailable) {setNotice("Sign in and check AI availability before generating.");return;}
    setBusy(true); setPhase("draft"); setNotice("");
    // One bounded request per missing slot. Preserve existing questions on failure.
    const additions: Record<string,Item> = {}; const failed: string[] = [];
    const missing = slots.filter(slot=>!items[slot.id]);
    if (!missing.length) {setBusy(false);setNotice("Every question already has a draft. Select a question to edit or revise it.");return;}
    for (const [index, slot] of missing.entries()) {
      setGenerationProgress(`Generating ${index + 1} of ${missing.length} missing questions`);
      try {
        const { body: result, status } = await retryInvalidMcq(async retry => {
          const response = await fetch("/api/generate",{method:"POST",headers:{...await authHeaders(),Accept:"application/x-ndjson"},signal:AbortSignal.timeout(130000),body:JSON.stringify({source,...sourcePayload(slot),subject,grade,board,topics:slot.topics,type:slot.type,format:slot.format ?? slot.type,skill:slot.skill ?? (slot.type==="mcq"?"recall":"explain"),style:slot.style ?? "direct",bloom:slot.bloom,difficulty:slot.difficulty,marks:slot.marks,existing_questions:existingQuestions(slot.id,{...items,...additions}),retry_invalid_options:retry})});
          return readGeneration(response, message => setGenerationProgress(`Question ${index + 1} of ${missing.length}: ${message}`));
        }, () => setGenerationProgress(`Question ${index + 1} of ${missing.length}: checking options and retrying once`));
        if (status===429) { failed.push(typeof result.error === "string" ? result.error : "Rate limit reached; retry remaining questions later."); break; }
        if (status >= 400) throw new Error(typeof result.error === "string" ? result.error : "Generation failed");
        additions[slot.id] = cleanGeneratedItem(result,source,slot,1,extraSources);
        setItems(previous=>({...previous,[slot.id]:additions[slot.id]}));
      } catch (error) { failed.push(`${slot.id}: ${error instanceof Error ? error.message : "generation failed"}`); }
    }
    setBusy(false); setGenerationProgress("");
    setNotice(failed.length ? `Some questions could not be generated (${failed.join(", ")}). Existing drafts were retained.` : "Draft ready for your review. Check every question and answer.");
  }
  function balanceAnswers() {
    const result = balanceMcqOptions(slots, items);
    if (!result.changed) { setNotice("No unreviewed MCQ options could be safely rebalanced."); return; }
    setItems(result.items);
    setNotice(`Rebalanced ${result.changed} unreviewed MCQ question${result.changed === 1 ? "" : "s"}. Review the options before use.`);
  }
  function approve() {
    if (!selected || !item || !valid(item,source,selected,extraSources)) {setNotice("Check the question, answer, options and source evidence first.");return;}
    if (!reviewer.trim()) {setNotice("Enter your name before recording review.");return;}
    setItems(previous=>({...previous,[selected.id]:{...previous[selected.id],teacher_approved:true,approved_version:previous[selected.id].version,reviewer:reviewer.trim()}}));
    setNotice("Review recorded for this version. Whole-paper review is still required.");
  }
  function paper() {
    return {plan:{total_marks:String(targetMarks),bloom_weights:bloomWeights(slots),sources:documents,slots:slots.map(slot=>({...slot,marks:String(slot.marks),topics:slot.topics.map(topic=>topic.trim()),source_id:"source-1",source_ids:documentsFor(slot).map(doc=>doc.id)}))},requirements:{total_marks:String(targetMarks),type_counts:Object.fromEntries(["mcq","short_answer"].map(type=>[type,slots.filter(slot=>slot.type===type).length]).filter(([,count])=>Number(count)>0)),bloom_weights:bloomWeights(slots)},items,metadata:{topic,subject,grade,board,syllabusOutcomes}};
  }
  function download() {
    if (errors.length) {setNotice(errors.join(" "));return;}
    const blob=new Blob([JSON.stringify(paper(),null,2)],{type:"application/json"}), url=URL.createObjectURL(blob), link=document.createElement("a");
    link.href=url; link.download="question-studio-draft.json"; link.click(); URL.revokeObjectURL(url);
  }
  function downloadText(kind:"student"|"answers") {
    if (Object.values(items).some(item=>item.image)) {setNotice("Text export cannot include attached images. Use the paper preview for now.");return;}
    try {
      const blob=new Blob([formatPaperText(topic,slots,items,kind)],{type:"text/plain;charset=utf-8"}), url=URL.createObjectURL(blob), link=document.createElement("a");
      link.href=url;link.download=kind==="student" ? "student-paper-draft.txt" : "answer-key-draft.txt";link.click();URL.revokeObjectURL(url);
    } catch(error) {setNotice(error instanceof Error ? error.message : "Could not export the paper.");}
  }
  function applyDraft(raw: unknown): boolean {
    const imported=parsePortalDraft(JSON.stringify(raw));
    if((source.trim() || slots.length || Object.keys(items).length) && !window.confirm("Opening this draft replaces your current work. Continue?"))return false;
    setSource(imported.source);setSourceProvenance(imported.sources[0]?.provenance ?? "unknown");setSourceTitle(imported.sources[0]?.title ?? "Primary source");setSourceLibraryReference(imported.sources[0]?.library_reference ?? null);setExtraSources(imported.sources.slice(1));setSourcePage(imported.sourcePage);setTopic(imported.topic);setSubject(imported.subject);setGrade(imported.grade);setBoard(imported.board);setSyllabusOutcomes(imported.syllabusOutcomes);setSlots(imported.slots);setItems(imported.items);setTargetMarks(imported.targetMarks);setAdvisory([]);setAdvisoryId("");
    setMcqCount(imported.slots.filter(s=>(s.format ?? s.type)==="mcq").length);setShortCount(imported.slots.filter(s=>(s.format ?? s.type)==="short_answer").length);setExtraCounts(Object.fromEntries(FORMATS.filter(f=>f!=="mcq" && f!=="short_answer").map(f=>[f,imported.slots.filter(s=>(s.format ?? s.type)===f).length])));
    setActive(imported.slots[0].id);setPhase("draft");setShowPreflight(false);setShowPaperPreview(false);setNotice("Draft opened. Recorded reviews are manual and whole-paper review is still required.");return true;
  }
  async function openDraft(event:React.ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0]; event.target.value=""; if(!file)return;
    if(file.size>1_000_000){setNotice("Choose a draft under 1 MB.");return;}
    try { if(applyDraft(JSON.parse(await file.text()))) setCloudReset(value=>value+1); }
    catch(error){setNotice(error instanceof Error?error.message:"Could not open this draft.");}
  }
  async function openSource(event:React.ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0];event.target.value="";if(!file)return;
    if(file.size>1_000_000){setNotice("Choose a source file under 1 MB.");return;}
    try{setSourceChoices(parseSourceChoices(await file.text()));setNotice("Choose a passage and check it against the original PDF.");}catch(error){setNotice(error instanceof Error?error.message:"Could not open source.");}
  }
  function selectSource(content:string, pdfPage:number|null, printedPage:string|null) {
    if (appendSource) {
      addSource(content,pdfPage,printedPage);return;
    }
    if(source!==content && Object.keys(items).length && !window.confirm("Replace the source and clear recorded approvals?"))return;
    editSource(content); setSourcePage({pdfPage,printedPage}); setNotice("Passage selected. Check it against the original source.");
  }
  if (authLoading || storageOwner !== autosaveKey) return <p role="status">Loading your workspace…</p>;
  return <div className="shell">
    <aside className="sidebar"><div className="brand"><span className="brand-icon"><GraduationCap size={21}/></span><span>question<span className="brand-light">studio</span><small>TEACHER WORKSPACE</small></span></div><div className="side-label">WORKSPACE</div><div className="nav-active"><BookOpen size={17}/> Question builder</div><div className="side-bottom"><div className="side-help"><b>Teacher in control</b><p>Every question remains a draft until you review it.</p></div></div></aside>
    <main className="main"><header className="topbar"><div className="breadcrumbs">WORKSPACE / QUESTION BUILDER</div>{signedIn ? <span className="private">{session.user.email} · <button className="outline" disabled={busy} onClick={()=>void signOut().catch(()=>setNotice("Could not sign out. Please try again."))}>Sign out</button></span> : <button className="outline" disabled={authLoading || !!authError} onClick={openAuth}>Sign in / Sign up</button>}</header><div className="content">
      <div className="heading"><div><div className="eyebrow">YOUR TEACHING WORKSPACE</div><h1>Let’s create your <em>question paper.</em></h1><p>Start with your material. You can review and edit everything before sharing.</p></div><div className="draft-actions"><label className="outline upload"><Upload size={16}/> Open draft<input aria-label="Open draft" type="file" accept=".json,application/json" disabled={busy} onChange={openDraft}/></label><button className="outline download" onClick={download} disabled={busy || !slots.length}><Download size={16}/> Download draft</button><button className="outline" onClick={()=>{setShowPaperPreview(false);setShowPreflight(true);}} disabled={busy || !slots.length}>Preview paper</button><button className="outline" onClick={()=>downloadText("student")} disabled={busy || !slots.length}>Student paper</button><button className="outline" onClick={()=>downloadText("answers")} disabled={busy || !slots.length}>Answer key</button></div></div>
      <CloudPapers key={`${session?.user.id ?? "guest"}:${cloudReset}`} disabled={busy} canSave={!!slots.length} getDraft={()=>{if(errors.length)throw new Error(errors.join(" "));return paper();}} openDraft={applyDraft}/>
      <div className="steps" aria-label="Paper creation steps"><button type="button" className={`step ${phase==="setup"?"current":""}`} aria-current={phase==="setup"?"step":undefined} disabled={busy} onClick={()=>{setShowPaperPreview(false);setShowPreflight(false);setDrawer(null);setPhase("setup");}}><span>1</span><div><b>Set up paper</b><small>Material and questions</small></div></button><div className="step-line"/><button type="button" className={`step ${phase==="plan"?"current":""}`} aria-current={phase==="plan"?"step":undefined} disabled={busy || !slots.length} onClick={()=>{setShowPaperPreview(false);setShowPreflight(false);setDrawer(null);setPhase("plan");}}><span>2</span><div><b>Review plan</b><small>Choose what to assess</small></div></button><div className="step-line"/><button type="button" className={`step ${phase==="draft"?"current":""}`} aria-current={phase==="draft"?"step":undefined} disabled={busy || !slots.length} onClick={()=>{setShowPaperPreview(false);setShowPreflight(false);setDrawer(null);setPhase("draft");}}><span>3</span><div><b>Review paper</b><small>Edit and approve</small></div></button></div>
      <div className="paper-context" aria-label="Paper summary"><strong>{topic.trim() || "Untitled paper"}</strong><span>{questionCount} {questionCount === 1 ? "question" : "questions"}</span><span>{targetMarks} {targetMarks === 1 ? "mark" : "marks"} target</span><span>{sourceCount} {sourceCount === 1 ? "source" : "sources"}</span></div>
      {authError && <p className="warning" role="alert">{authError}</p>}<div className="session-note">{storageFailed ? "Browser autosave is unavailable or the draft is too large. Download your work to keep it." : "Your work is saved in this browser. Use Saved papers to keep a copy in your account for another device."}</div>
      {showPreflight ? <PaperPreflight issues={[...inspectPaperPreflight(source,documents,slots,items,targetMarks),...(syllabusError ? [{severity:"unchecked" as const,message:syllabusError}] : syllabusCoverage?.outcomes.length ? syllabusCoverage.outcomes.filter(row=>row.status!=="drafted").map(row=>({severity:"warning" as const,message:`Syllabus outcome “${row.label}” is ${row.status === "unplanned" ? "not assigned to a question" : "planned but has no draft"}.`})) : [{severity:"unchecked" as const,message:"No teacher-defined syllabus outcomes were supplied; subject coverage is unchecked."}])]} onBack={()=>setShowPreflight(false)} onContinue={()=>{setShowPreflight(false);setShowPaperPreview(true);}} onEdit={id=>{setShowPreflight(false);setActive(id);setPhase("draft");setDrawer("draft");}}/> : showPaperPreview ? <PaperReadingView title={topic} slots={slots} items={items} onClose={()=>setShowPaperPreview(false)}/> : <div className={`workgrid phase-${phase}`}><section className="left"><div className="panel source-panel"><div className="section-heading"><div><div className="section-kicker">STEP 1 · MATERIAL</div><h2>What are you teaching?</h2><p>Add the material you want your questions to be based on.</p></div></div>
        <div className="requirements-grid"><label className="field-label">SUBJECT (OPTIONAL)<input maxLength={100} value={subject} disabled={busy} onChange={event=>editContext("subject",event.target.value)}/></label><label className="field-label">CLASS / GRADE (OPTIONAL)<input maxLength={100} value={grade} disabled={busy} onChange={event=>editContext("grade",event.target.value)}/></label><label className="field-label">BOARD / CURRICULUM (OPTIONAL)<input maxLength={100} value={board} disabled={busy} onChange={event=>editContext("board",event.target.value)}/></label></div><details className="source-options"><summary>Define syllabus outcomes (optional)</summary><p className="review-info">Enter one outcome per line. Match a question’s topic to an outcome to track assignments. This does not verify learning or syllabus completeness.</p><label className="field-label" htmlFor="syllabus-outcomes">SYLLABUS OUTCOMES</label><textarea id="syllabus-outcomes" rows={4} maxLength={20000} value={syllabusOutcomes} disabled={busy} onChange={event=>setSyllabusOutcomes(event.target.value)} placeholder={"Electric fields\nCurrent electricity"}/>{syllabusError && <p className="warning" role="alert">{syllabusError}</p>}{syllabusCoverage && syllabusCoverage.outcomes.length>0 && <p className="review-info">{syllabusCoverage.drafted} drafted · {syllabusCoverage.planned-syllabusCoverage.drafted} planned · {syllabusCoverage.unplanned} unplanned outcomes</p>}</details><label className="field-label" htmlFor="topic">TOPIC LABEL</label><input id="topic" value={topic} disabled={busy} onChange={event=>setTopic(event.target.value)} />
        <details className="source-options"><summary>Use saved or multiple sources</summary><label><input type="checkbox" checked={appendSource} disabled={busy} onChange={event=>setAppendSource(event.target.checked)}/> Add selected passages as separate sources</label><p className="review-disclaimer">Each source remains separate and cited by title and page where available. Select the sources for each question below.</p>
        <SourceLibrary disabled={busy} onSelect={passage=>selectSource(passage.content,passage.pdf_page,passage.printed_page)}/>
        <label className="outline upload"><Upload size={16}/> Open extracted pages or search results<input aria-label="Open extracted source" type="file" accept=".json,application/json" disabled={busy} onChange={openSource}/></label>
        {sourceChoices.length>0 && <div className="source-choices"><p>Check each passage against the original PDF.</p>{sourceChoices.map((choice,index)=><button key={index} className="outline" disabled={busy} onClick={()=>selectSource(choice.content,choice.page,choice.printedPage)}>PDF page {choice.page ?? "unknown"}: {choice.content.slice(0,100)}…</button>)}</div>}
        </details><div className="source-label-row"><label className="field-label" htmlFor="source">SOURCE TEXT {sourcePage?.pdfPage ? `(PDF page ${sourcePage.pdfPage})` : ""}</label><button type="button" className="text-button" disabled={busy} onClick={loadExample}>Try an example</button></div><textarea id="source" rows={7} placeholder="Paste a chapter, lesson notes, or a passage here…" value={source} disabled={busy} onChange={event=>editSource(event.target.value)}/>
        {extraSources.map((doc,index)=><div key={doc.id} className="concept-edit"><label className="field-label">SOURCE {index+2} TITLE<input value={doc.title ?? ""} maxLength={200} disabled={busy} onChange={event=>editExtraSources(extraSources.map(entry=>entry.id===doc.id?{...entry,title:event.target.value}:entry))}/></label>{doc.pdf_page && <p className="review-info">PDF page {doc.pdf_page}{doc.printed_page ? ` · printed page ${doc.printed_page}` : ""}</p>}<label className="field-label">SOURCE TEXT<textarea rows={4} value={doc.text} disabled={busy} onChange={event=>editExtraSources(extraSources.map(entry=>entry.id===doc.id?{...entry,text:event.target.value,pdf_page:null,printed_page:null}:entry))}/></label><button type="button" className="outline" disabled={busy} onClick={()=>editExtraSources(extraSources.filter(entry=>entry.id!==doc.id))}>Remove source</button></div>)}
        <button type="button" className="outline" disabled={busy || extraSources.length>=9} onClick={()=>addSource()}>Add source document</button>
        <p className="review-disclaimer">Check extraction and evidence against the original. AI suggestions and drafting send your source text to Google Gemini. Your Google project controls billing and free-tier limits.</p>
        {!signedIn && <p className="warning">Sign in to use AI drafting and your source library. <button className="outline" onClick={openAuth}>Sign in</button></p>}
      </div>
      <div className="panel blueprint"><div className="section-heading compact"><div><div className="section-kicker">STEP 1 · QUESTION MIX</div><h2>Choose question formats</h2><p>Enter how many questions you want in each format. You can adjust individual questions in the next step.</p></div></div>
        <div className="requirements-setup"><div className="requirements-grid">{FORMATS.slice(0,2).map(format=><label className="field-label" key={format}>{FORMAT_LABELS[format]}<input type="number" min="0" max="20" value={counts[format] ?? 0} disabled={busy} onChange={event=>changeCounts(format,Number(event.target.value))}/></label>)}<label className="field-label">TOTAL MARKS<input type="number" min="1" max="200" value={targetMarks} disabled={busy} onChange={event=>setTargetMarks(Number(event.target.value))}/></label></div><details className="format-options" open={FORMATS.slice(2).some(format=>(counts[format] ?? 0)>0) || undefined}><summary>More question formats</summary><div className="requirements-grid">{FORMATS.slice(2).map(format=><label className="field-label" key={format}>{FORMAT_LABELS[format]}<input type="number" min="0" max="20" value={counts[format] ?? 0} disabled={busy} onChange={event=>changeCounts(format,Number(event.target.value))}/></label>)}</div></details><p className="review-info">You can include up to 20 questions.</p>
        <button className="primary create-plan" disabled={busy || !source.trim()} onClick={makePlan}><Sparkles size={16}/> {slots.length ? "Update and review plan" : "Continue to question plan"}</button></div>
        {slots.length>0 && <div className="plan-review"><div className="section-heading compact"><div><div className="section-kicker">STEP 2 · YOUR PLAN</div><h2>Review your question plan</h2><p>Select a question to adjust its topic, marks or difficulty. The starting excerpts are not AI suggestions.</p></div><span className="plan-count">{slots.length} {slots.length === 1 ? "QUESTION" : "QUESTIONS"}</span></div>
        <button className="outline" disabled={busy || !modelAvailable || !signedIn} onClick={suggestWithLocalAi}>Suggest topics with AI</button>{syllabusCoverage && syllabusCoverage.outcomes.length>0 && <details className="coverage-panel"><summary>Syllabus assignments · {syllabusCoverage.drafted} drafted / {syllabusCoverage.outcomes.length} outcomes</summary><p>Exact topic-label matches only. Drafted does not mean verified or approved.</p><ul>{syllabusCoverage.outcomes.map(row=><li key={row.id}><span>{row.label}</span><strong>{row.status === "unplanned" ? "Not assigned" : row.status === "planned" ? "Assigned · no draft" : "Drafted"}</strong></li>)}</ul></details>}
        <div className="slot-list">{slots.map((slot,index)=><button key={slot.id} className={`slot-row ${active===slot.id?"selected":""}`} disabled={busy} onClick={()=>{setActive(slot.id);setDrawer("plan");}}><span className="slot-num">{index+1}</span><span className="slot-text"><b>Question {index+1}</b><span className="slot-tags"><span>{FORMAT_LABELS[slot.format ?? slot.type]}</span>{slot.topics.filter(Boolean).length ? slot.topics.filter(Boolean).map((topic, i)=><span key={i}>{topic}</span>) : <span>Add a topic</span>}</span><small>{slot.difficulty} · {slot.marks} {slot.marks===1?"mark":"marks"}</small></span><span className="slot-status">{items[slot.id]?.teacher_approved && valid(items[slot.id],source,slot,extraSources) ? "Reviewed":valid(items[slot.id],source,slot,extraSources)?"Drafted":"To draft"}</span></button>)}</div>
        <QuestionDrawer open={drawer === "plan"} title={selected ? `Edit question ${slots.findIndex(slot=>slot.id===selected.id)+1} plan` : "Edit question plan"} busy={busy} onClose={()=>setDrawer(null)}>{selected && <div className="concept-edit">{documents.length>1 && <fieldset><legend>Sources for this question</legend><p className="review-info">The primary source is always included. Choose any additional sources to send for this question.</p>{documents.map(doc=><label className="field-label" key={doc.id}><input type="checkbox" checked={!selected.source_ids || selected.source_ids.includes(doc.id)} disabled={busy || doc.id==="source-1"} onChange={event=>{const current=selected.source_ids ?? documents.map(entry=>entry.id);editSlot(selected.id,sourceSelectionPatch(selected,event.target.checked?[...current,doc.id]:current.filter(id=>id!==doc.id)));}}/> {doc.title || doc.id}{doc.pdf_page ? ` (PDF page ${doc.pdf_page})` : ""}</label>)}</fieldset>}{syllabusCoverage && syllabusCoverage.outcomes.length>0 && <fieldset className="outcome-picker"><legend>Assign syllabus outcomes</legend><p className="review-info">Choose outcomes as question topics. Check that each topic is supported by the source.</p>{syllabusCoverage.outcomes.map(outcome=><label key={outcome.id}><input type="checkbox" disabled={busy} checked={selected.topics.some(topic=>topic.normalize("NFKC").trim().replace(/\s+/gu," ").toLocaleLowerCase()===outcome.label.normalize("NFKC").trim().replace(/\s+/gu," ").toLocaleLowerCase())} onChange={()=>toggleSyllabusOutcome(selected,outcome.label)}/><span>{outcome.label}</span></label>)}</fieldset>}<label className="field-label" htmlFor="topics">QUESTION {slots.findIndex(s=>s.id===selected.id)+1} TOPICS <span>UP TO FIVE, SEPARATED BY SEMICOLONS</span></label><textarea id="topics" rows={3} value={selected.topics.join(";")} disabled={busy} onChange={event=>editSlot(selected.id,{topics:event.target.value.split(";")})}/><label className="field-label" htmlFor="plan-evidence-source">EXCERPT SOURCE<select id="plan-evidence-source" value={selected.source_quote_id ?? "source-1"} disabled={busy} onChange={event=>editSlot(selected.id,{source_quote_id:event.target.value,source_quote:""})}>{documentsFor(selected).map(doc=><option key={doc.id} value={doc.id}>{doc.title || doc.id}</option>)}</select></label><label className="field-label" htmlFor="plan-evidence">SOURCE EXCERPT FOR THIS QUESTION</label><textarea id="plan-evidence" rows={2} value={selected.source_quote} disabled={busy} onChange={event=>editSlot(selected.id,{source_quote:event.target.value})}/><p className="review-disclaimer">Copy an exact passage from the source; this identifies its location but does not prove support.</p>{selected.reason && <p>Suggestion: {selected.reason}</p>}{selected.suggested_marks && <p>Suggested marks: {selected.suggested_marks}. You decide whether to use them.</p>}<div className="requirements-grid"><label className="field-label" htmlFor="question-format">QUESTION FORMAT<select id="question-format" aria-label="Question format" value={selected.format ?? selected.type} disabled={busy} onChange={event=>changeSlotFormat(selected,event.target.value as QuestionFormat)}>{FORMATS.map(format=><option key={format} value={format}>{FORMAT_LABELS[format]}</option>)}</select></label><label className="field-label">SKILL<select value={selected.skill ?? (selected.type==="mcq"?"recall":"explain")} disabled={busy} onChange={event=>editSlot(selected.id,{skill:event.target.value as Slot["skill"]})}>{SKILLS.map(skill=><option key={skill} value={skill}>{skill}</option>)}</select></label><label className="field-label">STYLE<select value={selected.style ?? "direct"} disabled={busy} onChange={event=>editSlot(selected.id,{style:event.target.value as Slot["style"]})}>{STYLES.map(style=><option key={style} value={style}>{style.replaceAll("_"," ")}</option>)}</select></label></div><div className="requirements-grid"><label className="field-label">MARKS<input type="number" min="1" max="10" value={selected.marks} disabled={busy} onChange={event=>editSlot(selected.id,{marks:Number(event.target.value)})}/></label><label className="field-label">DIFFICULTY<select value={selected.difficulty} disabled={busy} onChange={event=>editSlot(selected.id,{difficulty:event.target.value as Slot["difficulty"]})}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label><label className="field-label">BLOOM LEVEL<select value={selected.bloom} disabled={busy} onChange={event=>editSlot(selected.id,{bloom:event.target.value as Slot["bloom"]})}><option value="remember">Remember</option><option value="understand">Understand</option><option value="apply">Apply</option><option value="analyze">Analyze</option><option value="evaluate">Evaluate</option></select></label></div></div>}<div className="drawer-footer">{selected && <button type="button" className="outline" onClick={()=>{setPhase("draft");setDrawer("draft");}} disabled={busy}>{item ? "Edit question draft" : "Create question draft"}</button>}<button type="button" className="primary" onClick={()=>setDrawer(null)} disabled={busy}>Done</button></div></QuestionDrawer>
        <p className="review-info">Planned {total} / {targetMarks} {targetMarks === 1 ? "mark" : "marks"}. Difficulty and Bloom are teacher-selected estimates.</p>{errors.length>0 && <p className="warning">{errors.join(" ")}</p>}
        {!signedIn && <p className="warning">Sign in to generate questions with AI. <button className="text-button" type="button" onClick={openAuth}>Sign in</button></p>}<div className="editor-actions"><button className="primary" disabled={busy || errors.length>0 || !modelAvailable || !signedIn} onClick={generatePaper}>Generate paper with AI</button><button className="outline" disabled={busy || errors.length>0} onClick={()=>{setShowPaperPreview(false);setShowPreflight(false);setDrawer(null);setPhase("draft");}}>Continue to manual draft</button></div>
        {generationProgress && <p role="status" className="review-info">{generationProgress}. Completed questions appear in the preview.</p>}
        {signedIn && !modelAvailable && <p className="review-disclaimer">AI suggestions are unavailable. You can still plan and draft manually.</p>}</div>}
      </div></section>
      <section className="right"><div className="panel progress"><div className="progress-header"><b>Your paper at a glance</b></div><div className="metrics"><div><strong>{ready}<span>/{slots.length}</span></strong><small>Drafted</small></div><div><strong>{approved}<span>/{slots.length}</span></strong><small>Reviewed</small></div><div><strong>{total}</strong><small>Planned marks</small></div></div><p>Review every question and answer before use.</p>{generationProgress && <p role="status" className="generation-status">{generationProgress}. Completed drafts appear below.</p>}</div>
      {slots.length>0 && <section className="panel paper-preview" aria-label="Paper draft preview"><div className="section-kicker">PAPER PREVIEW</div><h2>All questions</h2><p className="review-info">Select a question to edit it. Answers are hidden until you open them.</p><p className="review-info">Drafted topics: {topicCoverage.drafted} of {topicCoverage.planned} in your plan. Check the plan against your syllabus; syllabus coverage is not verified.</p>{qualityFindings.some(finding=>finding.code === "choice_balance") && <button type="button" className="outline" disabled={busy} onClick={balanceAnswers}>Balance unreviewed MCQ options</button>}{qualityFindings.length>0 && <div className="warning" role="status"><b>Paper checks for your review</b><p>These are suggestions, not automatic judgments. Check syllabus coverage against your own requirements.</p><ul>{qualityFindings.map((finding,index)=><li key={`${finding.code}-${index}`}>{finding.message}{finding.questionId && <button className="text-button" type="button" disabled={busy} onClick={()=>{setActive(finding.questionId!);setPhase("draft");setDrawer("draft");}}> Review</button>}</li>)}</ul></div>}{paperOverlapHints.length>0 && <div className="warning" role="status"><b>Check for repetition</b><p>Shared evidence may be appropriate for different questions. Compare what each question asks and rewards.</p><ul>{paperOverlapHints.map((hint,index)=><li key={index}>{hint}</li>)}</ul></div>}{slots.map((slot,index)=>{const draft=items[slot.id];return <article className="preview-question" key={slot.id}><div className="preview-title"><button className="preview-open" disabled={busy} onClick={()=>{setActive(slot.id);setPhase("draft");setDrawer("draft");}}>Question {index+1} <span>· {slot.marks} {slot.marks===1?"mark":"marks"}</span></button><button className="outline" disabled={busy} onClick={()=>{setActive(slot.id);setPhase("draft");setDrawer("draft");}}>Edit</button></div><div className="slot-tags"><span>{FORMAT_LABELS[slot.format ?? slot.type]}</span>{slot.topics.filter(Boolean).map((topic,i)=><span key={i}>{topic}</span>)}</div>{draft?.question ? <><p>{draft.question}</p>{draft.image && <QuestionImage image={draft.image}/ >}{draft.options && <ol type="A">{draft.options.map((option,i)=><li key={i}>{option || "—"}</li>)}</ol>}<details><summary>Show answer, evidence and marks</summary><p><b>Answer:</b> {draft.answer || "Not added"}</p>{draft.evidence ? <ul>{draft.evidence.map((entry,i)=><li key={i}><b>{entry.topic} — {documents.find(doc=>doc.id===(entry.source_id ?? "source-1"))?.title || entry.source_id || "Primary source"}:</b> {entry.quote || "Not added"}</li>)}</ul> : <p><b>Evidence:</b> {draft.quote || "Not added"}</p>}{draft.marking_points && <ul>{draft.marking_points.map((entry,i)=><li key={i}>{entry.criterion || "Not added"} — {entry.marks} marks</li>)}</ul>}</details></> : <p className="preview-empty">Not drafted yet</p>}</article>})}</section>}
      <QuestionDrawer open={drawer === "draft"} title={selected ? `Edit question ${slots.findIndex(slot=>slot.id===selected.id)+1} draft` : "Edit question draft"} busy={busy} onClose={()=>setDrawer(null)}><div className="panel editor" id="question-editor"><div className="editor-top"><div><div className="section-kicker">STEP 3 · REVIEW YOUR QUESTION</div><h2>{selected ? `Question ${slots.findIndex(s=>s.id===selected.id)+1}` : "Create a plan first"}</h2>{selected && <p>{FORMAT_LABELS[selected.format ?? selected.type]} · {selected.difficulty} · {selected.marks} {selected.marks === 1 ? "mark" : "marks"}</p>}</div><span className="draft-badge">{item?.teacher_approved && selected && valid(item,source,selected,extraSources)?"REVIEWED":"DRAFT"}</span></div>
      {selected && !item && <div className="empty"><h3>Start this question</h3><p>Add a question yourself or use AI if enabled.</p><button className="primary" disabled={busy || errors.length>0} onClick={()=>makeManual(selected)}><Plus size={17}/> Add manually</button>{" "}<button className="outline" disabled={busy || errors.length>0 || !modelAvailable || !signedIn} onClick={()=>generate(selected)}>{busy?<LoaderCircle size={16} className="spin"/>:<Sparkles size={16}/>} Generate with AI</button></div>}
      {selected && item && <div className="item-form"><label className="field-label">QUESTION<textarea rows={3} value={item.question} disabled={busy} onChange={event=>changeItem(selected.id,{question:event.target.value})}/></label>{item.options?.map((option,index)=><label className="field-label option" key={index}>OPTION {String.fromCharCode(65+index)}<input value={option} disabled={busy} onChange={event=>changeItem(selected.id,{options:item.options!.map((value,i)=>i===index?event.target.value:value)})}/></label>)}<label className="field-label">EXPECTED ANSWER<textarea rows={2} value={item.answer} disabled={busy} onChange={event=>changeItem(selected.id,{answer:event.target.value})}/></label><QuestionImageEditor key={`${selected.id}:${item.image?.path ?? "none"}`} image={item.image} disabled={busy} onChange={image=>changeItem(selected.id,{image})}/><QuestionEvidenceEditor item={item} slot={selected} sources={documentsFor(selected)} disabled={busy} onChange={patch=>changeItem(selected.id,patch)}/>{!valid(item,source,selected,extraSources) && <p className="warning">Check the question, answer, options, requested format, exact evidence for each topic, and the marking total.</p>}{overlapHints.length>0 && <div className="warning"><b>Possible repetition</b><ul>{overlapHints.map((hint,index)=><li key={index}>{hint}</li>)}</ul></div>}
      <label className="field-label">AI REVISION INSTRUCTIONS<textarea rows={2} maxLength={1000} value={feedback} disabled={busy || !signedIn || !modelAvailable} onChange={event=>setFeedback(event.target.value)} placeholder="For example, combine both topics"/></label><div className="editor-actions"><button className="outline" disabled={busy || errors.length>0 || !signedIn || !modelAvailable} onClick={()=>generate(selected)}>Regenerate this question</button><button className="outline" disabled={busy || !signedIn || !modelAvailable || !feedback.trim()} onClick={()=>generate(selected,feedback)}>Revise with AI</button><button className="outline" disabled={busy || !signedIn || !modelAvailable || !valid(item,source,selected,extraSources)} onClick={()=>checkWithAi(selected,item)}>Check with AI</button><button className="primary" disabled={busy} onClick={approve}><Check size={16}/> Record review</button></div>{advisoryId===selected.id && advisory.length>0 && <div className="advisory"><b>AI feedback — check before use</b><ul>{advisory.map((finding,index)=><li key={index}><strong>{finding.dimension}: {finding.verdict}</strong> — {finding.reason}</li>)}</ul></div>}<label className="field-label reviewer">REVIEWER NAME<input value={reviewer} disabled={busy} onChange={event=>setReviewer(event.target.value)}/></label></div>}
      </div></QuestionDrawer><div className="tip"><span>✳</span><p><b>Teacher review matters.</b> Check source support, answer correctness, ambiguity and marks. These checks do not approve the whole paper.</p></div></section></div>}
      {notice && <div role="status" className="notice">{notice}<button aria-label="Dismiss message" onClick={()=>setNotice("")}>×</button></div>}
      <PaperComparison disabled={busy}/><footer><span>QUESTION STUDIO / TEACHER WORKSPACE</span><span>Made for teachers, with teachers in control.</span></footer>
    </div></main></div>;
}
