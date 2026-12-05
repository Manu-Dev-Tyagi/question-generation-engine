/** Public MCP is fail-closed unless a canonical HTTPS resource is configured. */
export function mcpOAuthConfig(env: Record<string,string | undefined>) {
  const resource=env.MCP_RESOURCE_URL, supabase=env.SUPABASE_URL;
  if (!resource || !supabase || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabase)) return null;
  try {
    const parsed=new URL(resource);
    if (parsed.protocol !== "https:" || parsed.pathname !== "/mcp" || parsed.search || parsed.hash || parsed.username || parsed.password || parsed.href !== resource) return null;
    return {resource,issuer:`${supabase}/auth/v1`,metadata:`${parsed.origin}/.well-known/oauth-protected-resource/mcp`};
  } catch { return null; }
}

/** Call only on claims whose signature and expiration were verified by Supabase. */
export function validMcpClaims(claims: Record<string,unknown>, config: {resource:string;issuer:string}, now = Math.floor(Date.now()/1000)): boolean {
  const aud=claims.aud;
  return claims.iss === config.issuer && (aud === config.resource || (Array.isArray(aud) && aud.includes(config.resource))) &&
    typeof claims.sub === "string" && !!claims.sub && typeof claims.client_id === "string" && !!claims.client_id &&
    claims.role === "authenticated" && claims.is_anonymous !== true && typeof claims.exp === "number" && claims.exp > now &&
    (claims.nbf === undefined || (typeof claims.nbf === "number" && claims.nbf <= now));
}

/** Verify remotely supplied credentials before evaluating any claims or accessing tools. */
export async function verifyMcpBearer(
  header: string | null,
  config: {resource:string;issuer:string},
  verify: (token: string) => Promise<Record<string,unknown> | null>,
  onFailure?: (reason: "verification_failed" | "audience_mismatch" | "claims_rejected") => void,
): Promise<boolean> {
  const { bearerToken } = await import("./access-token");
  const token=bearerToken(header);
  if (!token) return false;
  try {
    const claims=await verify(token);
    if (!claims) { onFailure?.("verification_failed"); return false; }
    if (validMcpClaims(claims,config)) return true;
    const aud=claims.aud;
    onFailure?.(aud !== config.resource && !(Array.isArray(aud) && aud.includes(config.resource)) ? "audience_mismatch" : "claims_rejected");
    return false;
  } catch { onFailure?.("verification_failed"); return false; }
}
