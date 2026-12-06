import {test} from "node:test";
import assert from "node:assert/strict";
import {createSourceLibrary, type SourceInput} from "../lib/source-library";

test("source ingestion passes only the caller token, preserves declared provenance and does not fetch the attribution URL",async()=>{
  const previousUrl=process.env.SUPABASE_URL,previousKey=process.env.SUPABASE_PUBLISHABLE_KEY;
  process.env.SUPABASE_URL="https://abc123.supabase.co";process.env.SUPABASE_PUBLISHABLE_KEY="sb_publishable_test";
  const calls:{url:string;body:Record<string,unknown>;authorization:string|null}[]=[];
  const transport:typeof fetch=async(input,init)=>{
    calls.push({url:String(input),body:JSON.parse(String(init?.body)),authorization:new Headers(init?.headers).get("authorization")});
    return Response.json({source_id:"00000000-0000-4000-8000-000000000001",reused:false});
  };
  try {
    const source=createSourceLibrary("Bearer owner-token",{transport,split:async text=>[text],embed:async texts=>texts.map(()=>Array(384).fill(0.1))});
    const input:SourceInput={title:"Test",text:"पौधे प्रकाश से भोजन बनाते हैं।",provenance:"web_extracted",sourceUrl:"https://example.com/chapter"};
    const saved=await source.ingest(input);
    assert.equal(saved.chunkCount,1);assert.equal(saved.reused,false);assert.equal(calls.length,1);
    assert.match(calls[0].url,/\/rest\/v1\/rpc\/ingest_source_library$/);
    assert.equal(calls[0].authorization,"Bearer owner-token");
    assert.equal(calls[0].body.source_url,input.sourceUrl);assert.equal(calls[0].body.source_provenance,"web_extracted");
    await assert.rejects(source.ingest({...input,sourceUrl:"http://example.com"}),/HTTPS/);
    await assert.rejects(source.ingest({...input,sourceUrl:"https://user:password@example.com"}),/credentials/);
    assert.equal(calls.length,1);
  } finally {if(previousUrl===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=previousUrl;if(previousKey===undefined)delete process.env.SUPABASE_PUBLISHABLE_KEY;else process.env.SUPABASE_PUBLISHABLE_KEY=previousKey;}
});

test("search sends the selected owner-scoped source IDs to the database before limiting",async()=>{
  const previousUrl=process.env.SUPABASE_URL,previousKey=process.env.SUPABASE_PUBLISHABLE_KEY;
  process.env.SUPABASE_URL="https://abc123.supabase.co";process.env.SUPABASE_PUBLISHABLE_KEY="sb_publishable_test";
  let body:Record<string,unknown>={};
  try {
    const source=createSourceLibrary("Bearer owner-token",{embed:async texts=>texts.map(()=>Array(384).fill(0.1)),transport:async(_input,init)=>{body=JSON.parse(String(init?.body));return Response.json([]);}});
    const id="00000000-0000-4000-8000-000000000001";
    const result=await source.search({query:"प्रकाश",sourceIds:[id],limit:3});
    assert.deepEqual(body.source_ids,[id]);assert.equal(body.match_count,3);assert.deepEqual(result.matches,[]);
    await assert.rejects(source.search({query:"प्रकाश",sourceIds:["invalid"]}),/valid source/);
  } finally {if(previousUrl===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=previousUrl;if(previousKey===undefined)delete process.env.SUPABASE_PUBLISHABLE_KEY;else process.env.SUPABASE_PUBLISHABLE_KEY=previousKey;}
});

test("extracted PDF pages retain their page references through splitting and hashing",async()=>{
  const previousUrl=process.env.SUPABASE_URL,previousKey=process.env.SUPABASE_PUBLISHABLE_KEY;
  process.env.SUPABASE_URL="https://abc123.supabase.co";process.env.SUPABASE_PUBLISHABLE_KEY="sb_publishable_test";
  const requests:Record<string,unknown>[]=[];
  try {
    const source=createSourceLibrary("Bearer owner-token",{
      split:async text=>text.split("|"),embed:async texts=>texts.map(()=>Array(384).fill(0.1)),
      transport:async(_input,init)=>{requests.push(JSON.parse(String(init?.body)));return Response.json({source_id:"00000000-0000-4000-8000-000000000001",reused:false});},
    });
    const pages=[{text:"पहला|दूसरा",pdfPage:5,printedPage:"iv"},{text:"तीसरा",pdfPage:6,printedPage:"1"}];
    await source.ingest({title:"Hindi text",pages,provenance:"teacher_provided"});
    const chunks=requests[0].chunks as {content:string;pdf_page:number;printed_page:string}[];
    assert.deepEqual(chunks.map(({content,pdf_page,printed_page})=>({content,pdf_page,printed_page})),[
      {content:"पहला",pdf_page:5,printed_page:"iv"},{content:"दूसरा",pdf_page:5,printed_page:"iv"},{content:"तीसरा",pdf_page:6,printed_page:"1"},
    ]);
    await source.ingest({title:"Hindi text",pages:[{...pages[0],printedPage:"v"},pages[1]],provenance:"teacher_provided"});
    assert.notEqual(requests[0].document_hash,requests[1].document_hash);
    await assert.rejects(source.ingest({title:"Bad",pages:[pages[1],pages[0]],provenance:"teacher_provided"}),/increasing/);
    await assert.rejects(source.ingest({title:"Bad",text:"one",pages,provenance:"teacher_provided"}),/either/);
    await assert.rejects(source.ingest({title:"Bad",pages:Array.from({length:51},(_,i)=>({text:"x",pdfPage:i+1})),provenance:"teacher_provided"}),/50 passages/);
    assert.equal(requests.length,2);
  } finally {if(previousUrl===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=previousUrl;if(previousKey===undefined)delete process.env.SUPABASE_PUBLISHABLE_KEY;else process.env.SUPABASE_PUBLISHABLE_KEY=previousKey;}
});
