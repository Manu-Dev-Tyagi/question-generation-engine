"use client";

import { useEffect, useState } from "react";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";

type Passage = { id: string; content: string; pdf_page: number | null; printed_page: string | null };
type Props = { disabled: boolean; onSelect: (passage: Passage) => void };

/** A separate Supabase user session preserves database row-level security. */
export function SourceLibrary({ disabled, onSelect }: Props) {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState("mdtyagi21jan@gmail.com");
  const [passages, setPassages] = useState<Passage[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    async function setup() {
      try {
        const response = await fetch("/api/supabase-config", { cache: "no-store" });
        if (!response.ok) throw new Error("Source library is not configured.");
        const { url, key } = await response.json() as { url: string; key: string };
        const db = createClient(url, key, { auth: { flowType: "pkce", detectSessionInUrl: true } });
        const { data, error } = await db.auth.getSession();
        if (error) throw error;
        if (!active) return;
        setClient(db); setSession(data.session);
        const listener = db.auth.onAuthStateChange((_event, nextSession) => {
          if (active) { setSession(nextSession); if (!nextSession) setPassages([]); }
        });
        unsubscribe = () => listener.data.subscription.unsubscribe();
      } catch { if (active) setMessage("Could not initialize the source library."); }
    }
    void setup();
    return () => { active = false; unsubscribe?.(); };
  }, []);

  async function signIn() {
    if (!client || !email.trim()) return;
    if (window.location.hostname === "127.0.0.1") {
      setMessage("Open http://localhost:3000 instead so the email sign-in returns to this browser session.");
      return;
    }
    setBusy(true); setMessage("");
    const { error } = await client.auth.signInWithOtp({
      email: email.trim(), options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + "/" },
    });
    setMessage(error ? "Could not send a sign-in link. Check the email and try again." : "Check your email and open the new sign-in link in this browser.");
    setBusy(false);
  }

  async function loadPassages() {
    if (!client || !session) return;
    setBusy(true); setMessage("");
    const { data, error } = await client.from("source_chunks")
      .select("id,content,pdf_page,printed_page").order("created_at", { ascending: false }).limit(50);
    if (error) { setPassages([]); setMessage("Could not load passages from Supabase."); }
    else { setPassages((data || []) as Passage[]); if (!data?.length) setMessage("No indexed passages yet. Index a reviewed source first."); }
    setBusy(false);
  }

  async function signOut() {
    if (!client) return;
    setBusy(true);
    const { error } = await client.auth.signOut();
    if (error) setMessage("Could not sign out; try again.");
    setBusy(false);
  }

  return <div className="source-library">
    <label className="field-label" htmlFor="library-email">SUPABASE SOURCE LIBRARY</label>
    {!session ? <div><input id="library-email" type="email" value={email} disabled={busy || disabled} onChange={event => setEmail(event.target.value)} />
      <button className="outline" disabled={!client || busy || disabled || !email.trim()} onClick={signIn}>Email sign-in link</button></div> :
      <div><p>Signed in as {session.user.email}</p><button className="outline" disabled={busy || disabled} onClick={loadPassages}>Load my passages</button>{" "}
      <button className="outline" disabled={busy || disabled} onClick={signOut}>Sign out</button></div>}
    {message && <p role="status">{message}</p>}
    <div className="source-choices">{passages.map(passage => <button key={passage.id} className="outline" disabled={busy || disabled} onClick={() => onSelect(passage)}>
      PDF page {passage.pdf_page ?? "unknown"}: {passage.content.slice(0, 100)}…</button>)}</div>
  </div>;
}
