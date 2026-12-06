import { test } from "node:test";
import assert from "node:assert/strict";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildMcpDraft } from "../lib/mcp-plan";
import { createQuestionStudioMcpServer } from "../lib/mcp-server";
import { parsePortalDraft } from "../lib/draft";
import { applyQuestionProposal } from "../lib/mcp-proposal";

test("a host proposal preserves other questions and an existing figure",()=>{
  const draft=buildMcpDraft({title:"Plants",subject:"Science",grade:"10",total_marks:2,sources:[{title:"Notes",text:"Plants use light. Roots absorb water."}],questions:[
    {topics:["Plants"],format:"short_answer",marks:1,bloom:"remember",difficulty:"easy"},
    {topics:["Roots"],format:"short_answer",marks:1,bloom:"remember",difficulty:"easy"},
  ]});
  const items=draft.items as Record<string,{question:string;answer:string;quote:string;version:number;image?:{path:string;alt:string;caption:string}}>;
  const image={path:"00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.png",alt:"A plant",caption:"Plant"};
  items.q1={question:"State what plants use.",answer:"Light",quote:"Plants use light.",version:1,image};
  items.q2={question:"What do roots absorb?",answer:"Water",quote:"Roots absorb water.",version:1};
  const second=structuredClone(items.q2);
  const result=applyQuestionProposal(draft,"q1",{question:"Identify the energy source used by plants.",answer:"Light",quote:"Plants use light.",evidence:[{topic:"Plants",quote:"Plants use light.",source_id:"source-1"}],marking_points:[{criterion:"Identifies light",marks:1}]});
  const parsed=parsePortalDraft(JSON.stringify(result.draft));
  assert.deepEqual(parsed.items.q1.image,image);
  assert.deepEqual(parsed.items.q2,second);
  assert.equal(parsed.items.q1.version,2);
  assert.equal(items.q1.version,1);
});

test("host proposals are validated, unsaved until acceptance, revision checked and never call Gemini",async()=>{
  const paperId="00000000-0000-4000-8000-000000000001";
  let revision=1, writes=0, modelCalls=0;
  let stored:unknown=buildMcpDraft({title:"Plants",subject:"Science",grade:"10",total_marks:2,sources:[{title:"Notes",text:"Plants use light. Roots absorb water."}],questions:[
    {topics:["Plants"],format:"mcq",marks:1,bloom:"remember",difficulty:"easy"},
    {topics:["Roots"],format:"short_answer",marks:1,bloom:"remember",difficulty:"easy"},
  ]});
  const papers:typeof import("../lib/paper-api").handlePaperRequest=async(request,id)=>{
    assert.equal(request.headers.get("authorization"),"Bearer owner-token");
    if(id!==paperId) return Response.json({error:"Not found"},{status:404});
    if(request.method==="GET") return Response.json({paper:{id:paperId,revision,draft:stored}});
    const body=await request.json() as {expectedRevision:number;draft:unknown};
    if(body.expectedRevision!==revision) return Response.json({error:"conflict"},{status:409});
    writes++; stored=body.draft; revision++; return Response.json({paper:{id:paperId,revision,draft:stored}});
  };
  const model=async()=>{modelCalls++;throw Error("Unexpected model call")};
  const call=async(name:string,args:unknown)=>{
    const server=createQuestionStudioMcpServer("Bearer owner-token",model,papers);
    const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
    await server.connect(transport);
    try {const response=await transport.handleRequest(new Request("http://localhost/mcp",{method:"POST",headers:{"content-type":"application/json",accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}})}));return await response.json() as {result:{isError?:boolean;structuredContent?:Record<string,unknown>;content:{text:string}[]}};}
    finally {await server.close();}
  };
  const proposal={question:"What do plants use?",answer:"Light",quote:"Plants use light.",evidence:[{topic:"Plants",quote:"Plants use light.",source_id:"source-1"}],marking_points:[{criterion:"Identifies light",marks:1}],options:["Light","Sound","Wind","Heat"]};
  const args={paper_id:paperId,expected_revision:1,question_id:"q1",proposal};
  const preview=await call("propose_question_revision",args);
  assert.equal(preview.result.isError,undefined);
  assert.equal(preview.result.structuredContent?.kind,"question_revision_proposal");
  assert.equal(writes,0);
  assert.deepEqual(parsePortalDraft(JSON.stringify(stored)).items,{});
  for(const bad of [{...proposal,quote:"Invented quote."},{...proposal,marking_points:[{criterion:"Point",marks:2}]},{...proposal,options:["Light","Light","Wind","Heat"]},{...proposal,teacher_approved:true}]) {
    const rejected=await call("accept_question_revision",{...args,proposal:bad});
    assert.ok(rejected.result?.isError || !rejected.result);
    assert.equal(writes,0);
  }
  const accepted=await call("accept_question_revision",args);
  assert.equal(accepted.result.isError,undefined);
  assert.equal(writes,1);
  const parsed=parsePortalDraft(JSON.stringify(stored));
  assert.equal(parsed.items.q1.question,proposal.question);
  assert.equal(parsed.items.q1.teacher_approved,undefined);
  assert.equal(parsed.items.q2,undefined);
  assert.equal((await call("accept_question_revision",args)).result.isError,true);
  assert.equal(writes,1);
  assert.equal(modelCalls,0);
  assert.equal((await call("propose_question_revision",{...args,paper_id:"00000000-0000-4000-8000-000000000002"})).result.isError,true);
});
