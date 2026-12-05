import { createClient } from "@supabase/supabase-js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createQuestionStudioMcpServer } from "../../lib/mcp-server";
import { mcpOAuthConfig, verifyMcpBearer } from "../../lib/mcp-oauth";
import { requestAuth } from "../../lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public mode stays opt-in, with verified OAuth client identity and resource audience. */
export async function POST(request: Request): Promise<Response> {
  const incoming = new URL(request.url);
  const hostHeader=request.headers.get("host") ?? incoming.host;
  const origin=request.headers.get("origin");
  const local=process.env.NODE_ENV === "development" && process.env.MCP_LOCAL_PREVIEW === "true" &&
    /^(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?$/.test(hostHeader) &&
    ["localhost","127.0.0.1","[::1]"].includes(incoming.hostname);
  const config=mcpOAuthConfig(process.env);
  const remote=process.env.MCP_PUBLIC_ENABLED === "true" && config && hostHeader === new URL(config.resource).host;
  if (!local && !remote) return new Response("Not found",{status:404});
  const expectedOrigin=local ? `${incoming.protocol}//${hostHeader}` : new URL(config!.resource).origin;
  if (origin && origin !== expectedOrigin) {
    console.warn("MCP authentication rejected:", "origin_mismatch");
    return new Response("Forbidden",{status:403});
  }
  if (!local && config) {
    const url=process.env.SUPABASE_URL, key=process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return new Response("Authentication unavailable",{status:503});
    const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(10000)})}});
    const valid=await verifyMcpBearer(request.headers.get("authorization"),config,async token=>{
      const {data,error}=await client.auth.getClaims(token);
      return error || !data?.claims ? null : data.claims;
    }, reason => console.warn("MCP authentication rejected:", reason));
    if (!valid) return new Response("Unauthorized",{status:401,headers:{"WWW-Authenticate":`Bearer resource_metadata="${config.metadata}"`,"Cache-Control":"no-store"}});
  }
  const auth=await requestAuth(request);
  if (auth !== "authenticated") {
    console.warn("MCP authentication rejected:", auth === "unavailable" ? "user_check_unavailable" : "user_check_failed");
    return new Response(auth === "unavailable" ? "Authentication unavailable" : "Unauthorized",{status:auth === "unavailable" ? 503 : 401});
  }
  const server=createQuestionStudioMcpServer(request.headers.get("authorization"));
  const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true,maxRequestBodySize:1_050_000});
  try { await server.connect(transport); return await transport.handleRequest(request); }
  finally { await server.close(); }
}
