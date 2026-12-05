import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { reviewPaperDraft } from "./mcp-review";
import { handlePaperRequest } from "./paper-api";
import { POST as generateQuestion } from "../app/api/generate/route";

const reviewInput = { draft_json: z.string().max(1_000_000).describe("Question Studio draft JSON. Input is processed without saving.") };
const output = {
  status: z.enum(["needs_attention", "review_required"]),
  findings: z.array(z.object({severity:z.enum(["blocker","warning","unchecked"]),message:z.string(),questionId:z.string().optional()})),
  totalMarks:z.number(), questionCount:z.number(), draftedCount:z.number(),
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
export function createQuestionStudioMcpServer(authorization?: string | null): McpServer {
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
    async function paperCall(method:string, id?:string, body?:unknown) {
      const request=new Request(`http://localhost/api/papers${id ? `/${id}` : ""}`, {
        method, headers:{authorization:authorization!,"content-type":"application/json"},
        ...(body === undefined ? {} : {body:JSON.stringify(body)}),
      });
      const response=await handlePaperRequest(request,id);
      const value=await response.json();
      if (!response.ok) return {isError:true,content:[{type:"text" as const,text:JSON.stringify(value)}]};
      return {content:[{type:"text" as const,text:JSON.stringify(value)}]};
    }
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
      const response=await generateQuestion(request);const value=await response.json();
      return {...(!response.ok ? {isError:true} : {}),content:[{type:"text" as const,text:JSON.stringify(value)}]};
    });
    server.registerTool("list_saved_papers",{title:"List saved papers",description:"List up to 50 papers belonging to the signed-in teacher.",inputSchema:{},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}},async()=>paperCall("GET"));
    server.registerTool("get_saved_paper",{title:"Get a saved paper",description:"Return a teacher's saved paper including answers and sources; the connected client can see this teacher-only material.",inputSchema:{paper_id:paperId},_meta:{ui:{resourceUri:"ui://question-studio/paper-review.html"}},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}},async({paper_id})=>paperCall("GET",paper_id));
    server.registerTool("save_paper_draft",{title:"Save a new draft",description:"Save a new draft under the signed-in teacher's account. Existing review flags are cleared.",inputSchema:{draft_json:savedDraft},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false}},async({draft_json})=>{
      try{return await paperCall("POST",undefined,{draft:withoutModelApprovals(draft_json)});}catch{return {isError:true,content:[{type:"text" as const,text:"Invalid draft JSON."}]};}
    });
    server.registerTool("update_paper_draft",{title:"Update a saved draft",description:"Save changes only for the expected revision. All review flags are cleared. Reload on conflict.",inputSchema:{paper_id:paperId,expected_revision:z.number().int().positive(),draft_json:savedDraft},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false}},async({paper_id,expected_revision,draft_json})=>{
      try{return await paperCall("PUT",paper_id,{draft:withoutModelApprovals(draft_json),expectedRevision:expected_revision});}catch{return {isError:true,content:[{type:"text" as const,text:"Invalid draft JSON."}]};}
    });
  }
  return server;
}
