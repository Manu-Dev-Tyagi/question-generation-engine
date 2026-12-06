import { test } from "node:test";
import assert from "node:assert/strict";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createQuestionStudioMcpServer } from "../lib/mcp-server";
import { buildMcpDraft } from "../lib/mcp-plan";
import { parsePortalDraft, type Item } from "../lib/draft";

test("batch paper proposals are atomic, owner-scoped, revision checked and do not use a model",async()=>{
 const id="00000000-0000-4000-8000-000000000001",unknownId="00000000-0000-4000-8000-000000000002";
 const draft=buildMcpDraft({title:"Science",subject:"Science",grade:"10",total_marks:3,sources:[{title:"Notes",text:"Plants use light. Roots absorb water. Birds nest in trees."}],questions:[
  {topics:["plants"],format:"short_answer",marks:1,bloom:"remember",difficulty:"easy"},
  {topics:["roots"],format:"short_answer",marks:1,bloom:"remember",difficulty:"easy"},
  {topics:["birds"],format:"short_answer",marks:1,bloom:"remember",difficulty:"easy"},
 ]});
 const items=draft.items as Record<string,Item>;
 const image={path:"00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.png",alt:"Plant",caption:""};
 items.q1={question:"What do plants use?",answer:"Light",quote:"Plants use light.",version:1,image};
 items.q3={question:"Where do birds nest?",answer:"Trees",quote:"Birds nest in trees.",version:1};
 const unchanged=structuredClone(items.q3);
 let stored:unknown=draft,revision=1,writes=0,modelCalls=0;
 const papers:typeof import("../lib/paper-api").handlePaperRequest=async(request,paperId)=>{
  assert.equal(request.headers.get("authorization"),"Bearer owner");
  if(paperId!==id) return Response.json({error:"not found"},{status:404});
  if(request.method==="GET") return Response.json({paper:{id,revision,draft:stored}});
  const body=await request.json() as {draft:unknown;expectedRevision:number};
  if(body.expectedRevision!==revision) return Response.json({error:"conflict"},{status:409});
  writes++;revision++;stored=body.draft;return Response.json({paper:{id,revision,draft:stored}});
 };
 const generate=async()=>{modelCalls++;throw Error("Model must not be called")};
 const call=async(name:string,args:unknown)=>{
  const server=createQuestionStudioMcpServer("Bearer owner",generate,papers);
  const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
  await server.connect(transport);
  try {const response=await transport.handleRequest(new Request("http://localhost/mcp",{method:"POST",headers:{"content-type":"application/json",accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}})}));return await response.json() as {result?:{isError?:boolean;structuredContent?:Record<string,unknown>;content:{text:string}[]}};}
  finally {await server.close()}
 };
 const first={question:"Identify the energy used by plants.",answer:"Light",quote:"Plants use light.",evidence:[{topic:"plants",quote:"Plants use light.",source_id:"source-1"}],marking_points:[{criterion:"Light",marks:1}]};
 const second={question:"What do roots absorb?",answer:"Water",quote:"Roots absorb water.",evidence:[{topic:"roots",quote:"Roots absorb water.",source_id:"source-1"}],marking_points:[{criterion:"Water",marks:1}]};
 const args={paper_id:id,expected_revision:1,proposals:[{question_id:"q1",proposal:first},{question_id:"q2",proposal:second}]};
 const proposed=await call("propose_paper_questions",args);
 assert.equal(proposed.result?.isError,undefined);
 assert.equal(proposed.result?.structuredContent?.kind,"paper_questions_proposal");
 assert.equal(writes,0);
 assert.equal(parsePortalDraft(JSON.stringify(stored)).items.q2,undefined);
 const broken=await call("accept_paper_questions",{...args,proposals:[args.proposals[0],{question_id:"q2",proposal:{...second,quote:"Not in source"}}]});
 assert.equal(broken.result?.isError,true);
 assert.equal(writes,0);
 assert.equal((await call("propose_paper_questions",{...args,paper_id:unknownId})).result?.isError,true);
 assert.equal((await call("propose_paper_questions",{...args,proposals:[args.proposals[0],args.proposals[0]]})).result?.isError,true);
 const accepted=await call("accept_paper_questions",args);
 assert.equal(accepted.result?.isError,undefined);
 assert.equal(writes,1);assert.equal(revision,2);assert.equal(modelCalls,0);
 const parsed=parsePortalDraft(JSON.stringify(stored));
 assert.equal(parsed.items.q1.question,first.question);assert.deepEqual(parsed.items.q1.image,image);
 assert.equal(parsed.items.q1.teacher_approved,undefined);assert.equal(parsed.items.q2.question,second.question);
 assert.deepEqual(parsed.items.q3,unchanged);
 assert.equal((await call("accept_paper_questions",args)).result?.isError,true);
 assert.equal(writes,1);
});
