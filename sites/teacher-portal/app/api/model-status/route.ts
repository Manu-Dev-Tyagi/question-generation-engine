import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
/** External models are off by default; never expose a configured key. */
export async function GET() {
  const config = env as unknown as Record<string, string | undefined>;
  return Response.json({ available: config.ENABLE_EXTERNAL_MODEL === "true" && !!config.GEMINI_API_KEY, signedIn: !!await getChatGPTUser() }, {headers:{"Cache-Control":"no-store"}});
}
