import { authFailure, requestAuth } from "./server-auth";
import { createPaperStore, validateStoredDraft, validPaperId } from "./paper-store";
import { readBoundedText } from "./request-body";

const MAX_BODY_BYTES = 1024 * 1024;
const error = (status: number, message: string) => Response.json({error:message},{status,headers:{"Cache-Control":"no-store"}});
const result = (value: unknown, status = 200) => Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
type Dependencies = { authenticate: typeof requestAuth; store: typeof createPaperStore };
const defaults: Dependencies = { authenticate:requestAuth, store:createPaperStore };

/** All routes authenticate before opening the RLS-scoped storage client. */
export async function handlePaperRequest(request: Request, id?: string, deps: Dependencies = defaults): Promise<Response> {
  const auth = await deps.authenticate(request);
  const failure = authFailure(auth);
  if (failure) return failure;
  if (id !== undefined && !validPaperId(id)) return error(404,"Paper not found.");
  try {
    const store = deps.store(request.headers.get("authorization"));
    if (request.method === "GET") {
      if (id === undefined) return result({papers:await store.list()});
      const found=await store.get(id);
      return found ? result({paper:found}) : error(404,"Paper not found.");
    }
    if ((request.method !== "POST" || id !== undefined) && (request.method !== "PUT" || id === undefined)) return error(405,"Method not allowed.");
    let input: unknown;
    try { input=JSON.parse(await readBoundedText(request,MAX_BODY_BYTES)); }
    catch { return error(400,"Paper request must contain valid JSON under 1 MB."); }
    if (!input || typeof input !== "object" || Array.isArray(input)) return error(400,"A valid paper request is required.");
    const body=input as {draft?: unknown; expectedRevision?: unknown};
    try { validateStoredDraft(body.draft); }
    catch (err) { return error(400,err instanceof Error ? err.message : "A valid paper draft is required."); }
    if (id === undefined) return result({paper:await store.create(body.draft)},201);
    if (!Number.isSafeInteger(body.expectedRevision) || (body.expectedRevision as number) < 1) return error(400,"A valid expected revision is required.");
    const saved=await store.update(id,body.expectedRevision as number,body.draft);
    return saved ? result({paper:saved}) : error(409,"Paper changed or is unavailable. Reload before saving.");
  } catch { return error(503,"Paper storage is temporarily unavailable. Try again."); }
}
