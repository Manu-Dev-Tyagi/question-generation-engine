import { mcpOAuthConfig } from "../../../../lib/mcp-oauth";

/** Discovery remains unavailable until the public endpoint has been explicitly enabled. */
export async function GET(): Promise<Response> {
  const config=mcpOAuthConfig(process.env);
  if (process.env.MCP_PUBLIC_ENABLED !== "true" || !config) return new Response("Not found",{status:404});
  return Response.json({resource:config.resource,authorization_servers:[config.issuer],bearer_methods_supported:["header"]},{headers:{"Cache-Control":"public, max-age=300"}});
}
