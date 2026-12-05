import { test } from "node:test";
import assert from "node:assert/strict";
import { mcpOAuthConfig, validMcpClaims, verifyMcpBearer } from "../lib/mcp-oauth";
import { GET } from "../app/.well-known/oauth-protected-resource/mcp/route";

const env={MCP_RESOURCE_URL:"https://example.com/mcp",SUPABASE_URL:"https://project.supabase.co"};
const config=mcpOAuthConfig(env)!;
const claims={iss:config.issuer,aud:config.resource,sub:"user",client_id:"client",role:"authenticated",exp:200};
test("requires a canonical HTTPS resource and project issuer",()=>{
  assert.ok(config);assert.equal(mcpOAuthConfig({...env,MCP_RESOURCE_URL:"http://example.com/mcp"}),null);
  assert.equal(mcpOAuthConfig({...env,MCP_RESOURCE_URL:"https://example.com/mcp?x=1"}),null);
});
test("audience validation rejects wrong resource, issuer, non-OAuth and expired claims",()=>{
  assert.equal(validMcpClaims(claims,config,100),true);
  for (const patch of [{aud:"authenticated"},{iss:"https://other.example"},{client_id:undefined},{exp:99},{is_anonymous:true},{nbf:101}]) assert.equal(validMcpClaims({...claims,...patch},config,100),false);
  assert.equal(validMcpClaims({...claims,aud:["authenticated",config.resource]},config,100),true);
});
test("discovery stays disabled by default",async()=>{
  const old=process.env.MCP_PUBLIC_ENABLED;delete process.env.MCP_PUBLIC_ENABLED;
  try{assert.equal((await GET()).status,404);}finally{if(old!==undefined)process.env.MCP_PUBLIC_ENABLED=old;}
});


test("bearer verification fails closed without valid verified claims",async()=>{
 const signed={...claims,exp:Math.floor(Date.now()/1000)+60};
 assert.equal(await verifyMcpBearer("Bearer abc.def.ghi",config,async()=>signed),true);
 assert.equal(await verifyMcpBearer("Bearer abc.def.ghi",config,async()=>({...signed,aud:"authenticated"})),false);
 assert.equal(await verifyMcpBearer("Bearer abc.def.ghi",config,async()=>{throw Error("unavailable")}),false);
 assert.equal(await verifyMcpBearer(null,config,async()=>signed),false);
});

test("authentication diagnostics contain only fixed rejection categories",async()=>{
 const signed={...claims,exp:Math.floor(Date.now()/1000)+60};
 const reasons:string[]=[];
 const record=(reason:string)=>reasons.push(reason);
 await verifyMcpBearer("Bearer abc.def.ghi",config,async()=>({...signed,aud:"authenticated"}),record);
 await verifyMcpBearer("Bearer abc.def.ghi",config,async()=>({...signed,client_id:undefined}),record);
 await verifyMcpBearer("Bearer abc.def.ghi",config,async()=>null,record);
 await verifyMcpBearer(null,config,async()=>signed,record);
 assert.deepEqual(reasons,["audience_mismatch","claims_rejected","verification_failed"]);
});

test("public MCP challenges unauthenticated requests and rejects other hosts and origins",async()=>{
  const {POST}=await import("../app/mcp/route");
  const saved={...process.env};
  try{
    Object.assign(process.env,{NODE_ENV:"production",MCP_PUBLIC_ENABLED:"true",MCP_RESOURCE_URL:config.resource,SUPABASE_URL:env.SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY:"sb_publishable_example"});
    const missing=await POST(new Request(config.resource,{method:"POST",headers:{host:"example.com"}}));
    assert.equal(missing.status,401);assert.match(missing.headers.get("WWW-Authenticate")??"",/oauth-protected-resource\/mcp/);
    assert.equal((await POST(new Request(config.resource,{method:"POST",headers:{host:"other.example"}}))).status,404);
    assert.equal((await POST(new Request(config.resource,{method:"POST",headers:{host:"example.com",origin:"https://evil.example"}}))).status,403);
  }finally{for(const key of ["NODE_ENV","MCP_PUBLIC_ENABLED","MCP_RESOURCE_URL","SUPABASE_URL","SUPABASE_PUBLISHABLE_KEY"]) if(saved[key]===undefined)delete process.env[key];else Object.assign(process.env,{[key]:saved[key]});}
});
