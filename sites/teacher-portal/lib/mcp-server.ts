import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { reviewPaperDraft } from "./mcp-review";
import { handlePaperRequest } from "./paper-api";
import { POST as generateQuestion } from "../app/api/generate/route";
import { buildMcpDraft } from "./mcp-plan";
import { parsePortalDraft } from "./draft";
import { FORMATS } from "./question-design";
import { applyQuestionProposal, proposalSchema } from "./mcp-proposal";
import { createSourceLibrary } from "./source-library";

const reviewInput = { draft_json: z.string().max(1_000_000).describe("Question Studio draft JSON. Input is processed without saving.") };
const output = {
  status: z.enum(["needs_attention", "review_required"]),
  findings: z.array(z.object({severity:z.enum(["blocker","warning","unchecked"]),message:z.string(),questionId:z.string().optional()})),
  totalMarks:z.number(), questionCount:z.number(), draftedCount:z.number(),
  figures:z.array(z.object({questionId:z.string(),status:z.enum(["attached","missing","student_draws","none_detected"])})),
};

export function withoutModelApprovals(draftJson:string):unknown {
  const parsed:unknown=JSON.parse(draftJson);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid draft JSON.");
  const root=parsed as Record<string,unknown>;
  if (root.items && typeof root.items === "object" && !Array.isArray(root.items)) {
    for (const item of Object.values(root.items)) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        delete (item as Record<string,unknown>).teacher_approved;
        delete (item as Record<string,unknown>).approved_version;
        delete (item as Record<string,unknown>).reviewer;
      }
    }
  }
  return parsed;
}

/** Read-only tools operate on caller-supplied drafts and do not access stored user data. */
export function createQuestionStudioMcpServer(authorization?: string | null, generate: typeof generateQuestion = generateQuestion, papers: typeof handlePaperRequest = handlePaperRequest, libraryFactory: typeof createSourceLibrary = createSourceLibrary): McpServer {
  const server = new McpServer({name:"question-studio",version:"0.1.0"});
  server.registerResource("paper-review-view", "ui://question-studio/paper-review.html", {
    title:"Question Studio paper review", mimeType:"text/html;profile=mcp-app",
  }, async uri => ({contents:[{uri:uri.href,mimeType:"text/html;profile=mcp-app",text:await readFile(join(process.cwd(),"mcp-ui/paper-review.html"),"utf8")}]}));
  for (const [name,mode] of [["validate_paper_draft","plan"],["review_paper_draft","paper"]] as const) {
    server.registerTool(name, {
      title: mode === "plan" ? "Validate paper plan" : "Review paper draft",
      description: mode === "plan" ? "Check the plan in a supplied Question Studio draft. This does not approve a paper." : "Inspect a supplied Question Studio draft for blockers, warnings and unchecked teacher review. Results do not certify correctness.",
      inputSchema:reviewInput, outputSchema:output,
      ...(mode === "paper" ? {_meta:{ui:{resourceUri:"ui://question-studio/paper-review.html"}}} : {}),
      annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
    }, async ({draft_json}) => {
      try {
        const result=reviewPaperDraft(draft_json,mode);
        return {content:[{type:"text" as const,text:JSON.stringify(result)}],structuredContent:result};
      } catch(error) {
        return {isError:true,content:[{type:"text" as const,text:error instanceof Error ? error.message : "Invalid paper draft."}]};
      }
    });
  }
  if (authorization) {
    const paperId=z.string().uuid().describe("A paper ID returned by list_saved_papers.");
    const savedDraft=z.string().max(1_000_000).describe("A complete Question Studio draft JSON. Stored under the signed-in teacher's account.");
    async function paperRequest(method:string, id?:string, body?:unknown) {
      const request=new Request(`http://localhost/api/papers${id ? `/${id}` : ""}`, {
        method, headers:{authorization:authorization!,"content-type":"application/json"},
        ...(body === undefined ? {} : {body:JSON.stringify(body)}),
      });
      const response=await papers(request,id);
      const value=await response.json() as Record<string,unknown>;
      return {response,value};
    }
    async function paperCall(method:string, id?:string, body?:unknown) {
      const {response,value}=await paperRequest(method,id,body);
      if (!response.ok) return {isError:true,content:[{type:"text" as const,text:JSON.stringify(value)}]};
      return {content:[{type:"text" as const,text:JSON.stringify(value)}]};
    }
    const proposalInput={paper_id:paperId,expected_revision:z.number().int().positive(),question_id:z.string().min(1).max(80),proposal:proposalSchema};
    async function prepareProposal(input:{paper_id:string;expected_revision:number;question_id:string;proposal:z.infer<typeof proposalSchema>}) {
      const fetched=await paperRequest("GET",input.paper_id);
      if (!fetched.response.ok) throw new Error("Paper not found or unavailable.");
      const paper=fetched.value.paper as {revision:number;draft:unknown};
      if(paper.revision!==input.expected_revision) throw new Error("Paper changed or is unavailable. Reload before continuing.");
      return applyQuestionProposal(paper.draft,input.question_id,input.proposal);
    }
    server.registerTool("propose_question_revision", {
      title:"Preview a question change",
      description:"Validate a host-written question against the teacher's saved paper and show a before-and-after proposal. This does not save or approve it, and does not call Gemini. Ask the teacher to inspect the proposal before accepting it. Exact source quotation does not prove accuracy.",
      inputSchema:proposalInput,
      _meta:{ui:{resourceUri:"ui://question-studio/paper-review.html"}},
      annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
    },async input=>{
      try {
        const result=await prepareProposal(input);
        const value={kind:"question_revision_proposal",paper_id:input.paper_id,expected_revision:input.expected_revision,question_id:input.question_id,current_item:result.current,proposed_item:result.proposed,proposal:input.proposal,findings:result.findings,message:"Unsaved proposal. Review content and evidence; acceptance does not record teacher approval."};
        return {content:[{type:"text" as const,text:JSON.stringify(value)}],structuredContent:value};
      } catch(error) {return {isError:true,content:[{type:"text" as const,text:JSON.stringify({error:error instanceof Error ? error.message : "Proposal validation failed."})}]};}
    });
    server.registerTool("accept_question_revision", {
      title:"Accept a proposed question change",
      description:"Save a teacher-accepted proposal to the specified question only, after revalidating it against the current owner-scoped paper and expected revision. This records a draft, not teacher approval. Use only after the teacher has reviewed and explicitly accepted the proposal.",
      inputSchema:proposalInput,
      _meta:{ui:{visibility:["app"]}},
      annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false},
    },async input=>{
      try {
        const result=await prepareProposal(input);
        return await paperCall("PUT",input.paper_id,{draft:result.draft,expectedRevision:input.expected_revision});
      } catch(error) {return {isError:true,content:[{type:"text" as const,text:JSON.stringify({error:error instanceof Error ? error.message : "Could not save proposal."})}]};}
    });
    const batchInput={paper_id:paperId,expected_revision:z.number().int().positive(),proposals:z.array(z.object({question_id:z.string().min(1).max(80),proposal:proposalSchema}).strict()).min(1).max(20)};
    async function prepareBatch(input:{paper_id:string;expected_revision:number;proposals:Array<{question_id:string;proposal:z.infer<typeof proposalSchema>}>}) {
      if(new Set(input.proposals.map(item=>item.question_id)).size!==input.proposals.length) throw new Error("Each question must appear only once in a paper proposal.");
      const fetched=await paperRequest("GET",input.paper_id);
      if(!fetched.response.ok) throw new Error("Paper not found or unavailable.");
      const paper=fetched.value.paper as {revision:number;draft:unknown};
      if(paper.revision!==input.expected_revision) throw new Error("Paper changed or is unavailable. Reload before continuing.");
      let draft=paper.draft;
      const changes=[];
      for(const entry of input.proposals) {
        try {
          const result=applyQuestionProposal(draft,entry.question_id,entry.proposal);
          draft=result.draft;
          changes.push({question_id:entry.question_id,current_item:result.current,proposed_item:result.proposed,findings:result.findings});
        } catch(error) {
          throw new Error(`Question ${entry.question_id}: ${error instanceof Error ? error.message : "Proposal validation failed."}`);
        }
      }
      return {draft,changes};
    }
    server.registerTool("propose_paper_questions",{
      title:"Preview questions for a paper",
      description:"Validate host-written question drafts against the teacher's saved paper and show all proposed changes before saving. No changes are saved or approved, and Gemini is not called. Supply real source excerpts and marking points. Validation cannot establish semantic correctness; the teacher must review every question, answer and source.",
      inputSchema:batchInput,_meta:{ui:{resourceUri:"ui://question-studio/paper-review.html"}},
      annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
    },async input=>{
      try {
        const result=await prepareBatch(input);
        const value={kind:"paper_questions_proposal",paper_id:input.paper_id,expected_revision:input.expected_revision,proposals:input.proposals,changes:result.changes,message:"Unsaved paper proposal. Review every question; acceptance does not record teacher approval."};
        return {content:[{type:"text" as const,text:JSON.stringify(value)}],structuredContent:value};
      } catch(error){return {isError:true,content:[{type:"text" as const,text:JSON.stringify({error:error instanceof Error ? error.message : "Proposal validation failed."})}]};}
    });
    server.registerTool("accept_paper_questions",{
      title:"Accept proposed paper questions",
      description:"Save all teacher-accepted proposed questions together only if the current owner-scoped paper revision matches and every proposal passes validation. No partial write occurs. This saves unapproved drafts, not teacher approval; use only after the teacher reviews and explicitly accepts them.",
      inputSchema:batchInput,_meta:{ui:{visibility:["app"]}},
      annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false},
    },async input=>{
      try {const result=await prepareBatch(input);return await paperCall("PUT",input.paper_id,{draft:result.draft,expectedRevision:input.expected_revision});}
      catch(error){return {isError:true,content:[{type:"text" as const,text:JSON.stringify({error:error instanceof Error ? error.message : "Could not save paper proposal."})}]};}
    });
    const planSchema={
        title:z.string().min(1).max(200),subject:z.string().min(1).max(100),grade:z.string().min(1).max(100),board:z.string().max(100).optional(),
        total_marks:z.number().int().positive(),
        sources:z.array(z.object({title:z.string().max(200),text:z.string().min(1).max(20000),provenance:z.enum(["teacher_provided","ai_generated","unknown"]).optional().describe("Who supplied the text; never label AI-generated notes as teacher-provided textbook excerpts.")})).min(1).max(10),
        questions:z.array(z.object({topics:z.array(z.string().min(1).max(200)).min(1).max(5),format:z.enum(FORMATS),marks:z.number().int().min(1).max(10),bloom:z.enum(["remember","understand","apply","analyze","evaluate"]),difficulty:z.enum(["easy","medium","hard"])})).min(1).max(20),
    };
    const sourceIds=z.array(z.string().uuid()).min(1).max(10).describe("Source IDs from list_source_library. Only the selected teacher-owned sources will be searched.");
    const libraryResult=(value:unknown)=>({content:[{type:"text" as const,text:JSON.stringify(value)}]});
    const libraryError=(error:unknown)=>({isError:true,content:[{type:"text" as const,text:JSON.stringify({error:error instanceof Error ? error.message : "Source library is unavailable."})}]});
    server.registerTool("add_source_to_library",{
      title:"Add study material to your library",
      description:"Save supplied study text or host-extracted PDF pages and index them for semantic retrieval. Supply exactly one of text or pages; this tool does not extract PDF binaries or fetch URLs. Pass actual extracted text, not just a URL or a claim that a file was read. Clearly identify whether text was teacher-provided, extracted from a webpage, AI-generated, or unknown. Source URLs are metadata. Content is stored under the signed-in account and must be authorized for storage.",
      inputSchema:{title:z.string().trim().min(1).max(200),text:z.string().trim().min(1).max(100000).optional(),pages:z.array(z.object({text:z.string().trim().min(1).max(100000),pdfPage:z.number().int().positive(),printedPage:z.string().max(100).optional()}).strict()).min(1).max(100).optional(),provenance:z.enum(["teacher_provided","web_extracted","ai_generated","unknown"]),sourceUrl:z.string().url().max(2000).refine(value=>{try{const url=new URL(value);return url.protocol==="https:"&&!url.username&&!url.password;}catch{return false;}}).optional()},
      annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false},
    },async input=>{try{return libraryResult(await libraryFactory(authorization!).ingest(input));}catch(error){return libraryError(error);}});
    server.registerTool("list_source_library",{
      title:"List your study materials",
      description:"List indexed study materials owned by the signed-in teacher. A listed title is not proof of source accuracy or syllabus alignment.",inputSchema:{},
      annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
    },async()=>{try{return libraryResult({sources:await libraryFactory(authorization!).list()});}catch(error){return libraryError(error);}});
    server.registerTool("search_source_library",{
      title:"Find supporting source passages",
      description:"Search selected indexed study materials by meaning and return the actual matching text, source and page metadata. Similarity is only a retrieval hint: inspect each passage for factual support. Do not present AI-generated material as an official textbook excerpt.",
      inputSchema:{query:z.string().trim().min(1).max(1000),sourceIds,limit:z.number().int().min(1).max(10).optional()},
      annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
    },async input=>{try{return libraryResult(await libraryFactory(authorization!).search(input));}catch(error){return libraryError(error);}});
    server.registerTool("create_paper_plan_from_library",{
      title:"Create a paper plan from study material",
      description:"Retrieve actual passages from selected teacher-owned indexed sources for the requested question topics and save an unapproved plan. Only retrieved passages, not complete books, become the draft's sources. The teacher must inspect source origin and whether each passage supports the question. This creates empty question slots; it does not generate or save the chat's questions.",
      inputSchema:{title:planSchema.title,subject:planSchema.subject,grade:planSchema.grade,board:planSchema.board,total_marks:planSchema.total_marks,questions:planSchema.questions,sourceIds},
      _meta:{ui:{resourceUri:"ui://question-studio/paper-review.html"}},
      annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false},
    },async input=>{
      try {
        const library=libraryFactory(authorization!);
        const unique=[...new Set(input.questions.flatMap(question=>question.topics))];
        if(unique.length>20) throw new Error("This plan has more than 20 distinct topics. Split it into smaller plans.");
        const results:Awaited<ReturnType<typeof library.search>>[]=[];
        // Bound local model work rather than starting twenty inference requests at once.
        for(let offset=0;offset<unique.length;offset+=3) {
          results.push(...await Promise.all(unique.slice(offset,offset+3).map(query=>library.search({query,sourceIds:input.sourceIds,limit:1}))));
        }
        const byQuery=new Map(unique.map((query,index)=>[query,results[index]]));
        const selected=unique.map(query=>{
          const match=byQuery.get(query)?.matches[0];
          if(!match) throw new Error(`No indexed passage found for ${query}. Add relevant study material and retry.`);
          if(!input.sourceIds.includes(match.sourceId)) throw new Error("Source retrieval returned an unexpected document.");
          return match;
        });
        const byTopic=new Map(unique.map((query,index)=>[query,selected[index]]));
        const chunks=[...new Map(selected.map(match=>[match.chunkId,match])).values()];
        if(chunks.length>10 || chunks.reduce((sum,chunk)=>sum+chunk.content.length,0)>20000) throw new Error("Retrieved material exceeds the current paper limit. Use a smaller plan or narrower topics.");
        const sources=chunks.map(chunk=>({
          title:`[${chunk.sourceId}/${chunk.chunkId}] ${chunk.title}`.slice(0,200),text:chunk.content,
          provenance:chunk.provenance==="teacher_provided" ? "teacher_provided" as const : chunk.provenance==="ai_generated" ? "ai_generated" as const : "unknown" as const,
          // Preserve attribution in the raw saved paper. The portal's current parser does not expose this extension.
          library_reference:{source_id:chunk.sourceId,chunk_id:chunk.chunkId,source_url:chunk.sourceUrl,declared_provenance:chunk.provenance},
          ...(chunk.pdfPage ? {pdf_page:chunk.pdfPage} : {}),...(chunk.printedPage ? {printed_page:chunk.printedPage} : {}),
        }));
        const draft=buildMcpDraft({...input,sources});
        // The current paper schema requires source-1 on every slot. Other sources are limited to the matched topic passage.
        for(const [index,slot] of draft.plan.slots.entries()) {
          const chosen=input.questions[index].topics.map(topic=>`source-${chunks.findIndex(chunk=>chunk.chunkId===byTopic.get(topic)!.chunkId)+1}`);
          slot.source_ids=[...new Set(["source-1",...chosen])];
        }
        parsePortalDraft(JSON.stringify(draft));
        const saved=await paperRequest("POST",undefined,{draft});
        if(!saved.response.ok) return {isError:true,content:[{type:"text" as const,text:JSON.stringify(saved.value)}]};
        return libraryResult({...saved.value,retrieval_models:[...new Set(results.map(result=>result.modelId))],topic_matches:unique.map((topic,index)=>({topic,chunkId:selected[index].chunkId,similarity:selected[index].similarity})),retrieved_sources:chunks.map(chunk=>({sourceId:chunk.sourceId,chunkId:chunk.chunkId,title:chunk.title,provenance:chunk.provenance,sourceUrl:chunk.sourceUrl,pdfPage:chunk.pdfPage,printedPage:chunk.printedPage})),message:"Saved an empty paper plan with nearest passages. Similarity does not prove support; verify each passage and draft the questions."});
      } catch(error){return libraryError(error);}
    });
    server.registerTool("create_paper_plan", {
      title:"Create a paper plan",
      description:"Show an editable paper planning card using the teacher's source text and proposed question specifications. The teacher can revise the plan and save it in the card. The result is not approved. AI-written notes are not textbook evidence.",
      inputSchema:planSchema,
      _meta:{ui:{resourceUri:"ui://question-studio/paper-review.html"}},
      annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
    },async input=>{
      try {
        const draft=buildMcpDraft(input);
        return {content:[{type:"text" as const,text:JSON.stringify({draft_json:JSON.stringify(draft),message:"Plan created; questions remain unapproved and the draft has not been saved."})}]};
      } catch(error) {return {isError:true,content:[{type:"text" as const,text:error instanceof Error ? error.message : "Invalid paper plan."}]};}
    });
    server.registerTool("create_saved_paper_plan", {
      title:"Create and save a paper plan",
      description:"Create and save an unapproved paper plan for the signed-in teacher. Use the returned paper ID and revision with generate_saved_question. Source text must be identified honestly; AI-written notes are not textbook excerpts.",
      inputSchema:planSchema,
      annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false},
    },async input=>{
      try {return await paperCall("POST",undefined,{draft:buildMcpDraft(input)});}
      catch(error) {return {isError:true,content:[{type:"text" as const,text:error instanceof Error ? error.message : "Invalid paper plan."}]};}
    });
    async function generateDraftQuestion(draft_json:string, question_id:string) {
        const clean=withoutModelApprovals(draft_json) as {items:Record<string,unknown>;plan:{slots:Array<{id:string;source_quote?:string;source_quote_id?:string}>}};
        const draft=parsePortalDraft(JSON.stringify(clean));
        const slot=draft.slots.find(item=>item.id===question_id);
        if (!slot) throw new Error(`Question slot ${question_id} was not found.`);
        const others=draft.slots.filter(item=>item.id!==question_id && draft.items[item.id]).map(item=>({
          question:draft.items[item.id].question,topics:item.topics,answer:draft.items[item.id].answer,quote:draft.items[item.id].quote,
        }));
        const request=new Request("http://localhost/api/generate",{method:"POST",headers:{authorization:authorization!,origin:"http://localhost","content-type":"application/json"},body:JSON.stringify({
          source:draft.source,sources:draft.sources,source_id:"source-1",source_ids:slot.source_ids,
          existing_questions:others,topics:slot.topics,type:slot.type,format:slot.format ?? slot.type,bloom:slot.bloom,
          difficulty:slot.difficulty,skill:slot.skill,style:slot.style,marks:slot.marks,subject:draft.subject,grade:draft.grade,board:draft.board,
        })});
        const response=await generate(request);
        const value=await response.json() as Record<string,unknown>;
        if (!response.ok) throw new Error(typeof value.error === "string" ? value.error : "Generation failed. Existing draft is unchanged.");
        clean.items[question_id]={...value,version:(draft.items[question_id]?.version ?? 0)+1};
        const first=Array.isArray(value.evidence) ? value.evidence[0] as {quote?:unknown;source_id?:unknown} : undefined;
        const evidenceSource=typeof first?.source_id === "string" ? first.source_id : "source-1";
        const quote=typeof first?.quote === "string" ? first.quote : value.quote;
        const rawSlot=clean.plan.slots.find(entry=>entry.id===question_id);
        if (rawSlot && typeof quote === "string" && draft.sources.some(doc=>doc.id===evidenceSource && doc.text.includes(quote))) {
          rawSlot.source_quote=quote;rawSlot.source_quote_id=evidenceSource;
        }
        parsePortalDraft(JSON.stringify(clean));
        return clean;
    }
    server.registerTool("generate_planned_question", {
      title:"Generate one planned question",
      description:"Generate or regenerate a specific slot in a draft from create_paper_plan or get_saved_paper. Returns updated draft_json; save separately. Other questions are preserved and generated content is not teacher-approved.",
      inputSchema:{draft_json:savedDraft,question_id:z.string().min(1).max(80)},
      annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true},
    },async({draft_json,question_id})=>{
      try {
        const clean=await generateDraftQuestion(draft_json,question_id);
        return {content:[{type:"text" as const,text:JSON.stringify({question_id,draft_json:JSON.stringify(clean),message:"Question generated; save the draft and request teacher review."})}]};
      } catch(error) {return {isError:true,content:[{type:"text" as const,text:error instanceof Error ? error.message : "Invalid paper draft."}]};}
    });
    server.registerTool("generate_saved_question", {
      title:"Generate and save one question",
      description:"Generate one question in an existing saved paper and save it using the expected revision. On a conflict reload the paper; on failure the stored draft remains unchanged. Review flags are cleared and teacher review is required.",
      inputSchema:{paper_id:paperId,expected_revision:z.number().int().positive(),question_id:z.string().min(1).max(80)},
      annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true},
    },async({paper_id,expected_revision,question_id})=>{
      try {
        const fetched=await paperRequest("GET",paper_id);
        if (!fetched.response.ok) return {isError:true,content:[{type:"text" as const,text:JSON.stringify(fetched.value)}]};
        const paper=fetched.value.paper as {revision:number;draft:unknown};
        if (paper.revision!==expected_revision) throw new Error("Paper changed or is unavailable. Reload before generating.");
        const clean=await generateDraftQuestion(JSON.stringify(paper.draft),question_id);
        return await paperCall("PUT",paper_id,{draft:clean,expectedRevision:expected_revision});
      } catch(error) {return {isError:true,content:[{type:"text" as const,text:error instanceof Error ? error.message : "Generation failed; saved draft is unchanged."}]};}
    });
    server.registerTool("generate_question", {
      title:"Generate a question draft",
      description:"Generate one source-grounded question through the same server guardrails as the teacher portal. Supply existing_questions to check for repetition. Return value is an unapproved draft; saving it is a separate action.",
      inputSchema:{
        source:z.string().min(1).max(20000),
        sources:z.array(z.object({id:z.string().max(50),text:z.string().max(20000),title:z.string().max(200).optional()})).max(10).optional(),
        source_id:z.string().max(50).optional(),source_ids:z.array(z.string().max(50)).max(10).optional(),
        existing_questions:z.array(z.object({question:z.string().max(2000),topics:z.array(z.string().max(200)).max(5),answer:z.string().max(1500).optional(),quote:z.string().max(1500).optional(),source_id:z.string().max(80).optional()})).max(19).optional().describe("Other drafted questions used for repetition checks."),
        topics:z.array(z.string().min(1).max(200)).min(1).max(5),
        type:z.enum(["mcq","short_answer"]),
        format:z.enum(["mcq","short_answer","long_answer","very_short_answer","assertion_reason","case_based","numerical","matching","fill_blank"]),
        bloom:z.enum(["remember","understand","apply","analyze","evaluate"]),
        difficulty:z.enum(["easy","medium","hard"]),
        skill:z.enum(["recall","explain","apply","compare","calculate","infer","argue","interpret","prove"]).optional(),
        style:z.enum(["direct","scenario","data","source","real_world","multi_step"]).optional(),marks:z.number().int().min(1).max(10),
        subject:z.string().max(100).optional(),grade:z.string().max(100).optional(),board:z.string().max(100).optional(),
      },
      annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true},
    },async input=>{
      const request=new Request("http://localhost/api/generate",{method:"POST",headers:{authorization:authorization!,origin:"http://localhost","content-type":"application/json"},body:JSON.stringify(input)});
      const response=await generate(request);const value=await response.json();
      return {...(!response.ok ? {isError:true} : {}),content:[{type:"text" as const,text:JSON.stringify(value)}]};
    });
    server.registerTool("list_saved_papers",{title:"List saved papers",description:"List up to 50 papers belonging to the signed-in teacher.",inputSchema:{},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}},async()=>paperCall("GET"));
    server.registerTool("get_saved_paper",{title:"Get a saved paper",description:"Open the interactive paper review app for a saved paper. In a compatible host, the app appears alongside the conversation; tell the teacher to use the opened paper review panel and avoid claiming the panel is unavailable based only on the text response. This returns answers and sources, which the connected client can see.",inputSchema:{paper_id:paperId},_meta:{ui:{resourceUri:"ui://question-studio/paper-review.html"}},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}},async({paper_id})=>paperCall("GET",paper_id));
    server.registerTool("save_paper_draft",{title:"Save a new draft",description:"Save a new draft under the signed-in teacher's account. Existing review flags are cleared.",inputSchema:{draft_json:savedDraft},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false}},async({draft_json})=>{
      try{return await paperCall("POST",undefined,{draft:withoutModelApprovals(draft_json)});}catch{return {isError:true,content:[{type:"text" as const,text:"Invalid draft JSON."}]};}
    });
    server.registerTool("update_paper_draft",{title:"Update a saved draft",description:"Save changes only for the expected revision. All review flags are cleared. Reload on conflict.",inputSchema:{paper_id:paperId,expected_revision:z.number().int().positive(),draft_json:savedDraft},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false}},async({paper_id,expected_revision,draft_json})=>{
      try{return await paperCall("PUT",paper_id,{draft:withoutModelApprovals(draft_json),expectedRevision:expected_revision});}catch{return {isError:true,content:[{type:"text" as const,text:"Invalid draft JSON."}]};}
    });
  }
  return server;
}
