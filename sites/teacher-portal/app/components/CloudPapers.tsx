"use client";

import { useState } from "react";
import { useAuth } from "./AuthProvider";

type PaperSummary = { id: string; title: string; revision: number; updatedAt: string };
type Paper = PaperSummary & { draft: unknown };
type Props = { disabled: boolean; canSave: boolean; getDraft: () => unknown; openDraft: (draft: unknown) => boolean };

/** Explicit saves avoid silently replacing another device's changes. */
export function CloudPapers({ disabled, canSave, getDraft, openDraft }: Props) {
  const { client, session } = useAuth();
  const [papers, setPapers] = useState<PaperSummary[]>([]);
  const [selected, setSelected] = useState<PaperSummary | null>(null);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  if (!session) return null;
  async function request(path: string, init: RequestInit = {}) {
    if (!client) throw new Error("Sign in to access saved papers.");
    const { data } = await client.auth.getSession();
    if (!data.session || data.session.user.id !== session!.user.id) throw new Error("Your session changed. Sign in again.");
    const response = await fetch(path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" }, cache: "no-store" });
    const body = await response.json() as { error?: unknown; papers?: PaperSummary[]; paper?: Paper };
    if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : "Could not access saved papers.");
    return body;
  }
  async function list() {
    setWorking(true); setMessage("");
    try { const body = await request("/api/papers"); if (!Array.isArray(body.papers)) throw new Error("Unexpected paper list."); setPapers(body.papers); setMessage(body.papers.length ? "Select a saved paper to open." : "No saved papers yet."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not load papers."); }
    finally { setWorking(false); }
  }
  async function save(asNew: boolean) {
    setWorking(true); setMessage("");
    try {
      const draft = getDraft();
      const body = await request(asNew || !selected ? "/api/papers" : `/api/papers/${selected.id}`, {
        method: asNew || !selected ? "POST" : "PUT",
        body: JSON.stringify(asNew || !selected ? { draft } : { draft, expectedRevision: selected.revision }),
      });
      const paper = body.paper;
      if (!paper) throw new Error("Unexpected saved paper response.");
      setSelected({ id: paper.id, title: paper.title, revision: paper.revision, updatedAt: paper.updatedAt });
      setMessage("Paper saved to your account. Review remains your responsibility.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save paper."); }
    finally { setWorking(false); }
  }
  async function open(id: string) {
    setWorking(true); setMessage("");
    try {
      const { paper } = await request(`/api/papers/${id}`);
      if (!paper) throw new Error("Unexpected saved paper response.");
      if (openDraft(paper.draft)) {
        setSelected({ id: paper.id, title: paper.title, revision: paper.revision, updatedAt: paper.updatedAt });
        setMessage("Saved paper opened. Your browser copy will update as you work.");
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not open paper."); }
    finally { setWorking(false); }
  }
  return <details className="panel"><summary>Saved papers</summary>
    <p className="review-info">Save a copy to your account for access on another device. Changes are saved when you choose Save changes.</p>
    {selected && <p>Current saved paper: <strong>{selected.title}</strong> · revision {selected.revision}</p>}
    <div className="editor-actions">
      <button className="outline" type="button" disabled={disabled || working} onClick={() => void list()}>Show saved papers</button>
      <button className="outline" type="button" disabled={disabled || working || !canSave} onClick={() => void save(true)}>Save as new paper</button>
      {selected && <button className="primary" type="button" disabled={disabled || working || !canSave} onClick={() => void save(false)}>Save changes</button>}
    </div>
    {papers.length > 0 && <ul>{papers.map(paper => <li key={paper.id}><button className="text-button" type="button" disabled={disabled || working} onClick={() => void open(paper.id)}>Open {paper.title}</button> · revision {paper.revision}</li>)}</ul>}
    {message && <p role="status" className="review-info">{message}</p>}
  </details>;
}
