import { test } from "node:test";
import assert from "node:assert/strict";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createQuestionStudioMcpServer, withoutModelApprovals } from "../lib/mcp-server";
import { reviewPaperDraft } from "../lib/mcp-review";
import { POST } from "../app/mcp/route";
import { buildMcpDraft } from "../lib/mcp-plan";
import { parsePortalDraft } from "../lib/draft";
import { figureStatus } from "../lib/paper-preflight";

const draft = JSON.stringify({plan:{total_marks:"1",bloom_weights:{remember:"1",understand:"0",apply:"0",analyze:"0",evaluate:"0"},sources:[{id:"source-1",text:"Plants use light."}],slots:[{id:"q1",source_id:"source-1",type:"mcq",marks:"1",bloom:"remember",topics:["plants"],source_quote:"Plants use light."}]},items:{}});

test("paper plan builds an importable draft and checks the requested total",()=>{
  const input = {title:"Science",subject:"Science",grade:"10",total_marks:3,sources:[{title:"Notes",text:"Plants use light."}],questions:[
    {topics:["Plants"],format:"mcq" as const,marks:1,bloom:"remember" as const,difficulty:"easy" as const},
    {topics:["Light"],format:"short_answer" as const,marks:2,bloom:"understand" as const,difficulty:"medium" as const},
  ]};
  const built=buildMcpDraft(input);
  const parsed=parsePortalDraft(JSON.stringify(built));
  assert.equal(parsed.targetMarks,3);
  assert.deepEqual(parsed.slots.map(slot=>slot.id),["q1","q2"]);
  assert.deepEqual(parsed.items,{});
  assert.throws(()=>buildMcpDraft({...input,total_marks:4}),/total 3; expected 4/);
});

test("source provenance and figure status remain explicit in a review",()=>{
  const plan=buildMcpDraft({title:"Science",subject:"Science",grade:"10",total_marks:1,sources:[{title:"Notes",text:"Plants use light.",provenance:"ai_generated"}],questions:[{topics:["Plants"],format:"short_answer",marks:1,bloom:"remember",difficulty:"easy"}]});
  assert.equal(parsePortalDraft(JSON.stringify(plan)).sources[0].provenance,"ai_generated");
  assert.ok(reviewPaperDraft(JSON.stringify(plan),"paper").findings.some(f=>f.message.includes("AI-generated")));
  const item={question:"Draw a ray diagram.",answer:"A ray diagram",quote:"Plants use light.",version:1};
  assert.equal(figureStatus(item),"student_draws");
  assert.equal(figureStatus({...item,question:"Explain the following diagram."}),"missing");
  assert.equal(figureStatus({...item,question:"Explain the concept."}),"none_detected");
});

test("review reuses preflight and does not treat a draft as approved",()=>{
  const result=reviewPaperDraft(draft,"paper");
  assert.equal(result.status,"needs_attention");
  assert.ok(result.findings.some(issue=>issue.severity==="blocker"&&issue.questionId==="q1"));
  assert.ok(result.findings.some(issue=>issue.severity==="unchecked"));
  assert.equal(result.draftedCount,0);
  assert.equal(result.totalMarks,1);
  assert.ok(!JSON.stringify(result).includes("Plants use light"));
});

test("invalid and excessive draft data is rejected",()=>{
  assert.throws(()=>reviewPaperDraft("bad","paper"),/valid JSON/);
  assert.throws(()=>reviewPaperDraft("x".repeat(1_000_001),"paper"),/1 MB/);
});

test("MCP streamable HTTP discovers and calls the paper review tool",async()=>{
  const call=async(method:string,params:unknown,id:number)=>{
    const server=createQuestionStudioMcpServer();
    const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true,maxRequestBodySize:1_050_000});
    await server.connect(transport);
    try {
      const request=new Request("http://localhost/mcp",{method:"POST",headers:{"content-type":"application/json",accept:"application/json, text/event-stream","mcp-protocol-version":"2025-11-25"},body:JSON.stringify({jsonrpc:"2.0",id,method,params})});
      const response=await transport.handleRequest(request);
      assert.equal(response.status,200);
      return await response.json() as {result:{tools:Array<{name:string;_meta:{ui:{resourceUri:string}}}>;contents:Array<{mimeType:string;text:string}>;structuredContent:{status:string;draftedCount:number}}};
    } finally {await server.close();}
  };
  const listed=await call("tools/list",{},1);
  assert.deepEqual(listed.result.tools.map((tool:{name:string})=>tool.name),["validate_paper_draft","review_paper_draft"]);
  assert.equal(listed.result.tools[1]._meta.ui.resourceUri,"ui://question-studio/paper-review.html");
  const resource=await call("resources/read",{uri:"ui://question-studio/paper-review.html"},3);
  assert.match(resource.result.contents[0].mimeType,/mcp-app/);
  assert.match(resource.result.contents[0].text,/Question Studio/);
  const response=await call("tools/call",{name:"review_paper_draft",arguments:{draft_json:draft}},2);
  assert.equal(response.result.structuredContent.status,"needs_attention");
  assert.equal(response.result.structuredContent.draftedCount,0);
  assert.ok(!JSON.stringify(response).includes("Plants use light"));
});


test("HTTP entry remains disabled by default and rejects untrusted local origins",async()=>{
  const savedNodeEnv=process.env.NODE_ENV, savedFlag=process.env.MCP_LOCAL_PREVIEW;
  try {
    Object.assign(process.env,{NODE_ENV:"production",MCP_LOCAL_PREVIEW:"true"});
    assert.equal((await POST(new Request("http://localhost:3000/mcp",{method:"POST"}))).status,404);
    Object.assign(process.env,{NODE_ENV:"development",MCP_LOCAL_PREVIEW:"true"});
    assert.equal((await POST(new Request("https://public.example/mcp",{method:"POST"}))).status,404);
    assert.equal((await POST(new Request("http://localhost:3000/mcp",{method:"POST",headers:{origin:"https://evil.example"}}))).status,403);
    assert.equal((await POST(new Request("http://localhost:3000/mcp",{method:"POST",headers:{host:"127.0.0.1:3000",origin:"https://127.0.0.1:3000"}}))).status,403);
    assert.notEqual((await POST(new Request("http://localhost:3000/mcp",{method:"POST",headers:{host:"127.0.0.1:3000",origin:"http://127.0.0.1:3000"}}))).status,403);
  } finally {
    if(savedNodeEnv===undefined) Reflect.deleteProperty(process.env,"NODE_ENV"); else Object.assign(process.env,{NODE_ENV:savedNodeEnv});
    if(savedFlag===undefined) delete process.env.MCP_LOCAL_PREVIEW; else process.env.MCP_LOCAL_PREVIEW=savedFlag;
  }
});


test("MCP saves cannot manufacture teacher approval",()=>{
  const value=withoutModelApprovals(JSON.stringify({items:{q1:{question:"Q",teacher_approved:true,approved_version:1,reviewer:"AI"}}})) as {items:{q1:Record<string,unknown>}};
  assert.equal(value.items.q1.teacher_approved,undefined);
  assert.equal(value.items.q1.approved_version,undefined);
  assert.equal(value.items.q1.reviewer,undefined);
  assert.equal(value.items.q1.question,"Q");
});


test("authenticated saved-paper tool exposes the editor resource",async()=>{
 const server=createQuestionStudioMcpServer("Bearer fake.token");
 const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
 await server.connect(transport);
 try{const response=await transport.handleRequest(new Request("http://localhost/mcp",{method:"POST",headers:{"content-type":"application/json",accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list",params:{}})}));
 const data=await response.json() as {result:{tools:Array<{name:string;_meta?:{ui?:{resourceUri?:string}}}>}};
 assert.equal(data.result.tools.find(tool=>tool.name==="get_saved_paper")?._meta?.ui?.resourceUri,"ui://question-studio/paper-review.html");
 assert.equal(data.result.tools.find(tool=>tool.name==="create_paper_plan")?._meta?.ui?.resourceUri,"ui://question-studio/paper-review.html");
 }finally{await server.close()}
});

test("MCP creates an importable plan and generates only the requested slot",async()=>{
 const call=async(name:string,args:unknown)=>{
   const server=createQuestionStudioMcpServer("Bearer fake.token",async()=>Response.json({question:"What do plants use?",answer:"Light",quote:"Plants use light.",options:["Light","Sound","Wind","Heat"]}));
   const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
   await server.connect(transport);
   try {
     const response=await transport.handleRequest(new Request("http://localhost/mcp",{method:"POST",headers:{"content-type":"application/json",accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}})}));
     return await response.json() as {result:{isError?:boolean;content:{text:string}[]}};
   } finally {await server.close();}
 };
   const result=await call("create_paper_plan",{title:"Science",subject:"Science",grade:"10",total_marks:1,sources:[{title:"Notes",text:"Plants use light."}],questions:[{topics:["Plants"],format:"mcq",marks:1,bloom:"remember",difficulty:"easy"}]});
   assert.equal(result.result.isError,undefined);
   const plan=JSON.parse(result.result.content[0].text) as {draft_json:string};
   assert.equal(parsePortalDraft(plan.draft_json).slots[0].id,"q1");
   const missing=await call("generate_planned_question",{draft_json:plan.draft_json,question_id:"q2"});
   assert.equal(missing.result.isError,true);
   assert.match(missing.result.content[0].text,/not found/);
   const generated=await call("generate_planned_question",{draft_json:plan.draft_json,question_id:"q1"});
   assert.equal(generated.result.isError,undefined);
   const updated=JSON.parse(generated.result.content[0].text) as {draft_json:string};
   const question=parsePortalDraft(updated.draft_json).items.q1;
   assert.equal(question.question,"What do plants use?");
   assert.equal(question.version,1);
   assert.equal(question.teacher_approved,undefined);
   assert.equal(parsePortalDraft(updated.draft_json).slots[0].source_quote,"Plants use light.");
});

test("saved-question generation persists each result and rejects stale revisions",async()=>{
 const paperId="00000000-0000-4000-8000-000000000001";
 let stored:unknown, revision=0, generateCalls=0;
 const papers:typeof import("../lib/paper-api").handlePaperRequest=async(request)=>{
   if(request.method==="POST") {stored=((await request.json()) as {draft:unknown}).draft;revision=1;return Response.json({paper:{id:paperId,revision,draft:stored}});}
   if(request.method==="GET") return Response.json({paper:{id:paperId,revision,draft:stored}});
   const body=await request.json() as {expectedRevision:number;draft:unknown};
   if(body.expectedRevision!==revision) return Response.json({error:"conflict"},{status:409});
   stored=body.draft;revision++;return Response.json({paper:{id:paperId,revision,draft:stored}});
 };
 const generate=async()=>{generateCalls++;return Response.json({question:"What do plants use?",answer:"Light",quote:"Plants use light.",options:["Light","Sound","Wind","Heat"]})};
 const call=async(name:string,args:unknown)=>{
   const server=createQuestionStudioMcpServer("Bearer fake.token",generate,papers);
   const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
   await server.connect(transport);
   try {const response=await transport.handleRequest(new Request("http://localhost/mcp",{method:"POST",headers:{"content-type":"application/json",accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}})}));return await response.json() as {result:{isError?:boolean;content:{text:string}[]}};}
   finally {await server.close();}
 };
 const created=await call("create_saved_paper_plan",{title:"Science",subject:"Science",grade:"10",total_marks:1,sources:[{title:"Notes",text:"Plants use light."}],questions:[{topics:["Plants"],format:"mcq",marks:1,bloom:"remember",difficulty:"easy"}]});
 assert.equal(created.result.isError,undefined);
 const generated=await call("generate_saved_question",{paper_id:paperId,expected_revision:1,question_id:"q1"});
 assert.equal(generated.result.isError,undefined);
 assert.equal(revision,2);
 assert.equal(parsePortalDraft(JSON.stringify(stored)).items.q1.answer,"Light");
 const stale=await call("generate_saved_question",{paper_id:paperId,expected_revision:1,question_id:"q1"});
 assert.equal(stale.result.isError,true);
 assert.equal(generateCalls,1);
 assert.equal(revision,2);
});
