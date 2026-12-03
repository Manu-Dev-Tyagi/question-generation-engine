import { env } from "cloudflare:workers";

/** These are public project configuration values, never a service-role key. */
export async function GET() {
  const config = env as unknown as Record<string, string | undefined>;
  const url = config.SUPABASE_URL;
  const key = config.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    return Response.json({ error: "Source library is not configured." }, { status: 503 });
  }
  return Response.json({ url, key }, { headers: { "Cache-Control": "no-store" } });
}
