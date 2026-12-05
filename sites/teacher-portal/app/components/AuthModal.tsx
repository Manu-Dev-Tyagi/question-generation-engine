"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import "./auth-modal.css";

export type AuthMode = "sign-in" | "sign-up" | "reset-password" | "update-password";

export function AuthModal({ client, mode, onModeChange, onClose }: {
  client: SupabaseClient;
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const isPasswordOnly = mode === "update-password";

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  function changeMode(next: AuthMode) {
    setPassword(""); setConfirmPassword(""); setMessage(""); setFailure("");
    onModeChange(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(""); setFailure("");
    if ((mode === "sign-up" || isPasswordOnly) && password !== confirmPassword) {
      setFailure("Passwords do not match."); return;
    }
    if ((mode === "sign-up" || isPasswordOnly) && password.length < 8) {
      setFailure("Choose a password with at least 8 characters."); return;
    }
    setBusy(true);
    try {
      if (mode === "sign-in") {
        const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
        if (error || !data.session) throw new Error("Check your email and password, or reset your password.");
        setPassword(""); onClose(); return;
      }
      if (mode === "sign-up") {
        const { data, error } = await client.auth.signUp({
          email: email.trim(), password, options: { emailRedirectTo: window.location.origin + "/" },
        });
        if (error) throw new Error("Could not create your account. Check the details and try again.");
        setPassword(""); setConfirmPassword("");
        if (data.session) { onClose(); return; }
        setMessage("If this email can be registered, check your inbox to confirm it, then sign in.");
      } else if (mode === "reset-password") {
        const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + "/" });
        if (error) throw new Error("Could not send the reset email. Please try again.");
        setMessage("If an account exists for this email, check your inbox for a password reset link.");
      } else {
        const { error } = await client.auth.updateUser({ password });
        if (error) throw new Error("Could not update the password. Request a new reset link and try again.");
        setPassword(""); setConfirmPassword(""); setMessage("Your password is updated. You can continue.");
      }
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally { setBusy(false); }
  }

  const title = mode === "sign-in" ? "Welcome back" : mode === "sign-up" ? "Create your account" : mode === "reset-password" ? "Reset your password" : "Choose a new password";
  return <dialog className="auth-dialog" ref={dialog} aria-labelledby="auth-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="auth-heading"><div><p className="auth-kicker">QUESTION STUDIO</p><h2 id="auth-title">{title}</h2></div>
      <button type="button" className="auth-close" onClick={onClose} aria-label="Close sign in" disabled={busy}>×</button></div>
    <p className="auth-description">{mode === "reset-password" ? "We'll email you a secure reset link." : isPasswordOnly ? "Enter the password you'd like to use from now on." : "Sign in to create and review your question papers."}</p>
    <form onSubmit={submit}>
      {!isPasswordOnly && <label>Email address<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} disabled={busy} autoFocus /></label>}
      {mode !== "reset-password" && <label>Password<input type="password" autoComplete={mode === "sign-in" ? "current-password" : "new-password"} required value={password} onChange={event => setPassword(event.target.value)} disabled={busy} autoFocus={isPasswordOnly} /></label>}
      {(mode === "sign-up" || isPasswordOnly) && <p className="auth-description">Use at least 8 characters.</p>}
      {(mode === "sign-up" || isPasswordOnly) && <label>Confirm password<input type="password" autoComplete="new-password" required value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} disabled={busy} /></label>}
      {failure && <p className="auth-error" role="alert">{failure}</p>}
      {message && <p className="auth-message" role="status">{message}</p>}
      <button className="auth-submit" type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "sign-in" ? "Sign in" : mode === "sign-up" ? "Create account" : mode === "reset-password" ? "Send reset link" : "Update password"}</button>
    </form>
    {mode === "sign-in" && <div className="auth-links"><button type="button" onClick={() => changeMode("reset-password")} disabled={busy}>Forgot password?</button><button type="button" onClick={() => changeMode("sign-up")} disabled={busy}>Create account</button></div>}
    {(mode === "sign-up" || mode === "reset-password") && <div className="auth-links"><button type="button" onClick={() => changeMode("sign-in")} disabled={busy}>Back to sign in</button></div>}
    {isPasswordOnly && message && <div className="auth-links"><button type="button" onClick={onClose}>Continue</button></div>}
  </dialog>;
}
