import { createClient } from "@supabase/supabase-js";
import { env } from "cloudflare:workers";
import { verifyBearer, type AuthResult } from "./access-token";

/** Verify every request with Supabase Auth; never trust a decoded token alone. */
export async function requestAuth(request: Request): Promise<AuthResult> {
  const config = env as unknown as Record<string, string | undefined>;
  const url = config.SUPABASE_URL;
  const key = config.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return "unavailable";
  return verifyBearer(request.headers.get("authorization"), async token => {
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10000) }) },
    });
    const { data, error } = await supabase.auth.getUser(token);
    if (error) return !error.status || error.status >= 500 ? "unavailable" : "unauthenticated";
    return data.user && !data.user.is_anonymous ? "authenticated" : "unauthenticated";
  });
}

export function authFailure(status: AuthResult): Response | null {
  if (status === "authenticated") return null;
  return status === "unavailable"
    ? Response.json({ error: "Sign-in verification is temporarily unavailable. Try again." }, { status: 503 })
    : Response.json({ error: "Please sign in to continue." }, { status: 401 });
}
