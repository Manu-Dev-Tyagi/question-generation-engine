"use client";

import { useEffect, useState } from "react";
import type { OAuthAuthorizationDetails } from "@supabase/supabase-js";
import { useAuth } from "./AuthProvider";

export function OAuthConsent({ authorizationId }: { authorizationId: string }) {
  const { client, session, loading, error, openAuth } = useAuth();
  const [details, setDetails] = useState<OAuthAuthorizationDetails | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!client || !session || !authorizationId) return;
    let active = true;
    void client.auth.oauth.getAuthorizationDetails(authorizationId).then(({data,error:requestError}) => {
      if (!active) return;
      if (requestError || !data) { setMessage("This authorization request is invalid or expired."); return; }
      if ("redirect_url" in data) { window.location.assign(data.redirect_url); return; }
      setDetails(data);
    }).catch(() => { if (active) setMessage("Could not load the authorization request. Please try again."); });
    return () => { active = false; };
  }, [client, session, authorizationId]);
  async function decide(allow: boolean) {
    if (!client || !details || !session) return;
    setBusy(true); setMessage("");
    try {
      const result = allow ? await client.auth.oauth.approveAuthorization(details.authorization_id) : await client.auth.oauth.denyAuthorization(details.authorization_id);
      if (result.error) throw result.error;
    } catch { setMessage("Could not complete the request. Please try again."); setBusy(false); }
  }
  return <main className="content"><section className="panel" style={{maxWidth:640,margin:"4rem auto"}}>
    <div className="section-kicker">QUESTION STUDIO CONNECTION</div><h1>Connect your account</h1>
    {loading ? <p role="status">Loading account…</p> : error ? <p role="alert">{error}</p> : !authorizationId ? <p role="alert">This authorization link is missing or invalid.</p> : !session ? <><p>Sign in to review this connection request.</p><button type="button" className="primary" onClick={openAuth}>Sign in</button></> : message ? null : details ? <>
      <p><strong>{details.client.name || "An application"}</strong> wants to connect to your Question Studio account.</p>
      <p>Signed in as {session.user.email}. The connected application may access your paper drafts, questions, sources and answer keys and can make draft changes.</p>
      <p>Requested scopes: {details.scope || "none"}</p><p>Redirect address: {details.redirect_uri}</p>
      <div className="editor-actions"><button type="button" className="outline" disabled={busy} onClick={()=>void decide(false)}>Deny</button><button type="button" className="primary" disabled={busy} onClick={()=>void decide(true)}>Allow connection</button></div>
    </> : <p role="status">Checking the connection request…</p>}
    {message && <p role="alert">{message}</p>}
  </section></main>;
}
