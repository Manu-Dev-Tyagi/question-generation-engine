/** Parse a bearer credential without trusting its contents as identity. */
export function bearerToken(header: string | null): string | null {
  if (!header || header.length > 8199) return null;
  const match = /^Bearer ([A-Za-z0-9._~-]+)$/i.exec(header);
  return match?.[1] ?? null;
}

export type AuthResult = "authenticated" | "unauthenticated" | "unavailable";

/** Identity must come from the auth service, never from unverified JWT claims. */
export async function verifyBearer(header: string | null, verify: (token: string) => Promise<AuthResult>): Promise<AuthResult> {
  const token = bearerToken(header);
  if (!token) return "unauthenticated";
  try { return await verify(token); } catch { return "unavailable"; }
}
