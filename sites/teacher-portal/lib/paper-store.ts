import { createClient } from "@supabase/supabase-js";
import { bearerToken } from "./access-token";
import { parsePortalDraft } from "./draft";

/** Every database request carries the caller's token and is subject to RLS. */
export function createPaperStore(authorization: string | null) {
  const token = bearerToken(authorization);
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) throw new Error("Paper storage unavailable.");
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10000) }) },
  });
  const fields = "id,revision,draft,updated_at";
  return {
    async list() {
      const { data, error } = await client.from("question_papers").select(fields).order("updated_at", {ascending:false}).limit(50);
      if (error) throw new Error("Paper storage unavailable.");
      return (data ?? []).map(row => summary(row));
    },
    async get(id: string) {
      const { data, error } = await client.from("question_papers").select(fields).eq("id",id).maybeSingle();
      if (error) throw new Error("Paper storage unavailable.");
      return data ? validateStoredPaper(data) : null;
    },
    async create(draft: unknown) {
      const { data, error } = await client.from("question_papers").insert({draft}).select(fields).single();
      if (error || !data) throw new Error("Paper storage unavailable.");
      return validateStoredPaper(data);
    },
    async update(id: string, expectedRevision: number, draft: unknown) {
      const { data, error } = await client.rpc("update_question_paper",{p_id:id,p_expected_revision:expectedRevision,p_draft:draft}).select(fields).maybeSingle();
      if (error) throw new Error("Paper storage unavailable.");
      return data ? validateStoredPaper(data) : null;
    },
  };
}

type Row = {id:string; revision:number; draft:unknown; updated_at:string};
export function normalizePaperTitle(value: unknown): string {
  if (typeof value !== "string") return "Untitled paper";
  return value.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,200) || "Untitled paper";
}
function summary(row: Row) {
  const draft = row.draft as {metadata?: {topic?: unknown}};
  return {id:row.id,revision:row.revision,title:normalizePaperTitle(draft?.metadata?.topic),updatedAt:row.updated_at};
}
/** Stored rows may also be written through PostgREST: validate every detailed read. */
export function validateStoredPaper(row: Row) {
  validateStoredDraft(row.draft);
  return {...summary(row),draft:row.draft};
}
export function validateStoredDraft(draft: unknown): void {
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) throw new Error("A valid paper draft is required.");
  parsePortalDraft(JSON.stringify(draft));
}
export function validPaperId(id: string): boolean { return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id); }
