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
