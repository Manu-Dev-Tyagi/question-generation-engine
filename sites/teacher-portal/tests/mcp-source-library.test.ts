import { test } from "node:test";
import assert from "node:assert/strict";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createQuestionStudioMcpServer } from "../lib/mcp-server";
import { parsePortalDraft } from "../lib/draft";
import type { createSourceLibrary } from "../lib/source-library";
import type { handlePaperRequest } from "../lib/paper-api";

test("MCP builds a paper from selected retrieved passages, not URLs or invented context",async()=>{
  const documentId="00000000-0000-4000-8000-000000000001";
  const otherId="00000000-0000-4000-8000-000000000002";
  const chunks=[
    {sourceId:documentId,chunkId:"00000000-0000-4000-8000-000000000011",title:"Science notes",content:"Plants use light.",provenance:"web_extracted",sourceUrl:"https://example.org/notes",pdfPage:2,printedPage:"2",similarity:.9},
    {sourceId:documentId,chunkId:"00000000-0000-4000-8000-000000000012",title:"Science notes",content:"Roots absorb water.",provenance:"ai_generated",sourceUrl:null,pdfPage:3,printedPage:"3",similarity:.8},
  ];
  let stored:unknown, revision=0, generatedFrom:Record<string,unknown>|undefined;
  const factory=((authorization:string)=>{
    assert.equal(authorization,"Bearer owner-token");
    return {
      ingest:async()=>({}),list:async()=>[],
      search:async(input:{query:string;sourceIds:string[]})=>{
        assert.deepEqual(input.sourceIds,[documentId]);
        const matches=input.query==="plants" ? [chunks[0]] : input.query==="roots" ? [chunks[1]] : [];
        return {query:input.query,modelId:"test-model",matches};
      },
    };
  }) as unknown as typeof createSourceLibrary;
  const papers:typeof handlePaperRequest=async(request)=>{
    if(request.method==="GET") return Response.json({paper:{id:otherId,revision,draft:stored}});
    const body=await request.json() as {draft:unknown;expectedRevision?:number};
    if(request.method==="PUT" && body.expectedRevision!==revision) return Response.json({error:"conflict"},{status:409});
    stored=body.draft;revision++;return Response.json({paper:{id:otherId,revision,draft:stored}});
  };
  const generate=async(request:Request)=>{
    generatedFrom=await request.json() as Record<string,unknown>;
    return Response.json({question:"What do roots absorb?",answer:"Water",quote:"Roots absorb water."});
  };
  const call=async(name:string,args:unknown)=>{
    const server=createQuestionStudioMcpServer("Bearer owner-token",generate,papers,factory);
    const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
    await server.connect(transport);
    try{const response=await transport.handleRequest(new Request("http://localhost/mcp",{method:"POST",headers:{"content-type":"application/json",accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}})}));return await response.json() as {result:{isError?:boolean;content:{text:string}[]}};}
    finally{await server.close();}
  };
  const request={title:"Test",subject:"Science",grade:"10",total_marks:2,sourceIds:[documentId],questions:[
    {topics:["plants"],format:"short_answer",marks:1,bloom:"remember",difficulty:"easy"},
    {topics:["roots"],format:"short_answer",marks:1,bloom:"remember",difficulty:"easy"},
  ]};
  const response=await call("create_paper_plan_from_library",request);
  assert.equal(response.result.isError,undefined);
  const data=JSON.parse(response.result.content[0].text);
  assert.equal(data.retrieved_sources[0].sourceId,documentId);
  assert.equal(data.retrieved_sources[0].provenance,"web_extracted");
  const paper=parsePortalDraft(JSON.stringify(stored));
  assert.equal(paper.sources[0].text,"Plants use light.");
  assert.equal(paper.sources[0].pdf_page,2);
  assert.equal(paper.sources[0].provenance,"unknown");
  assert.deepEqual(paper.sources[0].library_reference,{source_id:documentId,chunk_id:chunks[0].chunkId,source_url:"https://example.org/notes",declared_provenance:"web_extracted"});
  assert.equal(paper.sources[1].provenance,"ai_generated");
  assert.deepEqual(paper.slots[1].source_ids,["source-1","source-2"]);
  assert.deepEqual(paper.items,{});
  const generated=await call("generate_saved_question",{paper_id:otherId,expected_revision:1,question_id:"q2"});
  assert.equal(generated.result.isError,undefined);
  assert.ok(Array.isArray(generatedFrom?.sources) && generatedFrom.sources.some((source:{text:string})=>source.text==="Roots absorb water."));
  assert.equal(parsePortalDraft(JSON.stringify(stored)).items.q2.question,"What do roots absorb?");
  assert.equal(revision,2);
  const malformed=structuredClone(stored) as {plan:{sources:Array<{library_reference:{source_url:string}}>} };
  malformed.plan.sources[0].library_reference.source_url="http://localhost/private";
  assert.throws(()=>parsePortalDraft(JSON.stringify(malformed)),/source URL is invalid/);
  stored=undefined;
  const missing=await call("create_paper_plan_from_library",{...request,questions:[{...request.questions[0],topics:["not indexed"]},{...request.questions[1]}]});
  assert.equal(missing.result.isError,true);
  assert.match(missing.result.content[0].text,/No indexed passage/);
  assert.equal(stored,undefined);
});
