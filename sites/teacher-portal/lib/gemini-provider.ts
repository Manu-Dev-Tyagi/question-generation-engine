const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"] as const;

/** One fallback for unavailable models only. Never retry quota or auth failures. */
export async function requestGemini(apiKey: string, payload: unknown, transport: typeof fetch = fetch): Promise<Response> {
  for (let index = 0; index < MODELS.length; index++) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let response: Response;
    try {
      response = await Promise.race([
        transport(`https://generativelanguage.googleapis.com/v1beta/models/${MODELS[index]}:generateContent`, {
          method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify(payload), signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new DOMException("Model request timed out", "TimeoutError")); }, 60000);
        }),
      ]);
    } finally { if (timer) clearTimeout(timer); }
    if (index === 0 && (response.status === 503 || response.status === 404)) {
      await response.body?.cancel();
      continue;
    }
    return response;
  }
  throw new Error("Model unavailable");
}

/** Optional educational context is data, never model instructions. */
export function educationalContext(body: Record<string,unknown>): Record<string,string> | null {
  const result: Record<string,string> = {};
  for (const key of ["subject","grade","board"]) {
    const value = body[key];
    if (value === undefined || value === "") continue;
    if (typeof value !== "string" || value.length > 100 || !value.trim()) return null;
    result[key] = value.trim();
  }
  return result;
}
