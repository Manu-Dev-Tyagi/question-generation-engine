import { test } from "node:test";
import assert from "node:assert/strict";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createQuestionStudioMcpServer, withoutModelApprovals } from "../lib/mcp-server";
import { reviewPaperDraft } from "../lib/mcp-review";
import { POST } from "../app/mcp/route";

const draft = JSON.stringify({plan:{total_marks:"1",bloom_weights:{remember:"1",understand:"0",apply:"0",analyze:"0",evaluate:"0"},sources:[{id:"source-1",text:"Plants use light."}],slots:[{id:"q1",source_id:"source-1",type:"mcq",marks:"1",bloom:"remember",topics:["plants"],source_quote:"Plants use light."}]},items:{}});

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
 }finally{await server.close()}
});
