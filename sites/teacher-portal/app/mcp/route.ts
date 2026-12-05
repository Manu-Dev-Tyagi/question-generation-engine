import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createQuestionStudioMcpServer } from "../../lib/mcp-server";
import { requestAuth } from "../../lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Local development only until standards-compliant OAuth and resource validation are configured. */
export async function POST(request: Request): Promise<Response> {
  const host = new URL(request.url).hostname;
  if (process.env.NODE_ENV !== "development" || process.env.MCP_LOCAL_PREVIEW !== "true" || !["localhost","127.0.0.1","[::1]"].includes(host)) {
    return new Response("Not found",{status:404});
  }
  // Browser-originated requests must come from this same local origin.
  const origin=request.headers.get("origin");
  const hostHeader=request.headers.get("host") ?? new URL(request.url).host;
  // Next may normalize 127.0.0.1 to localhost in request.url; compare the
  // browser origin to the actual Host header, while still restricting it to loopback.
  if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?$/.test(hostHeader)) return new Response("Forbidden",{status:403});
  if (origin && origin !== `${new URL(request.url).protocol}//${hostHeader}`) return new Response("Forbidden",{status:403});
  const auth = await requestAuth(request);
  if (auth !== "authenticated") return new Response(auth === "unavailable" ? "Authentication unavailable" : "Unauthorized",{status:auth === "unavailable" ? 503 : 401});
  const server=createQuestionStudioMcpServer(request.headers.get("authorization"));
  const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true,maxRequestBodySize:1_050_000});
  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
