import { requestAuth } from "../../../lib/server-auth";
/** External models are off by default; never expose a configured key. */
export async function GET(request: Request) {
  const config = process.env;
  const auth = await requestAuth(request);
  return Response.json({ available: config.ENABLE_EXTERNAL_MODEL === "true" && !!config.GEMINI_API_KEY, signedIn: auth === "authenticated", ...(auth === "unavailable" ? { authUnavailable: true } : {}) }, {headers:{"Cache-Control":"no-store"}});
}
