"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";

type Passage = { id: string; content: string; pdf_page: number | null; printed_page: string | null };
type Props = { disabled: boolean; onSelect: (passage: Passage) => void };

/** The shared signed-in session preserves database row-level security. */
export function SourceLibrary({ disabled, onSelect }: Props) {
  const { client, session, loading, error: authError, openAuth } = useAuth();
  const [passages, setPassages] = useState<Passage[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const currentUserId = useRef<string | null>(null);
  const accountVersion = useRef(0);

  useEffect(() => {
    const nextUserId = session?.user.id ?? null;
    if (currentUserId.current !== nextUserId) {
      currentUserId.current = nextUserId;
      accountVersion.current += 1;
      setPassages([]);
      setMessage("");
    }
  }, [session?.user.id]);

  async function loadPassages() {
    if (!client || !session) return;
    const version = accountVersion.current;
    setBusy(true); setMessage("");
    const { data, error } = await client.from("source_chunks")
      .select("id,content,pdf_page,printed_page").order("created_at", { ascending: false }).limit(50);
    if (version !== accountVersion.current) { setBusy(false); return; }
    if (error) { setPassages([]); setMessage("Could not load passages from Supabase."); }
    else { setPassages((data || []) as Passage[]); if (!data?.length) setMessage("No indexed passages yet. Index a reviewed source first."); }
    setBusy(false);
  }

  return <div className="source-library">
    <p className="field-label">YOUR SOURCE LIBRARY</p>
    {!session ? <button className="outline" disabled={loading || !client || disabled} onClick={openAuth}>Sign in to load your passages</button> :
      <button className="outline" disabled={busy || disabled} onClick={loadPassages}>Load my passages</button>}
    {(message || authError) && <p role="status">{message || authError}</p>}
    <div className="source-choices">{passages.map(passage => <button key={passage.id} className="outline" disabled={busy || disabled} onClick={() => onSelect(passage)}>
      PDF page {passage.pdf_page ?? "unknown"}: {passage.content.slice(0, 100)}…</button>)}</div>
  </div>;
}
