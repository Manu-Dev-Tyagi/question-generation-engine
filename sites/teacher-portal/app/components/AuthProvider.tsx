"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { AuthModal, type AuthMode } from "./AuthModal";

type AuthContextValue = {
  client: SupabaseClient | null;
  session: Session | null;
  loading: boolean;
  error: string;
  openAuth: () => void;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<AuthMode | null>(null);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    async function setup() {
      try {
        const response = await fetch("/api/supabase-config", { cache: "no-store" });
        if (!response.ok) throw new Error("Account sign-in is not configured.");
        const { url, key } = await response.json() as { url: string; key: string };
        if (!active) return;
        const db = createClient(url, key, { auth: { flowType: "pkce", detectSessionInUrl: true } });
        const listener = db.auth.onAuthStateChange((event, nextSession) => {
          if (!active) return;
          setSession(nextSession);
          if (event === "PASSWORD_RECOVERY") setMode("update-password");
        });
        unsubscribe = () => listener.data.subscription.unsubscribe();
        const { data, error: sessionError } = await db.auth.getSession();
        if (sessionError) throw sessionError;
        if (active) { setClient(db); setSession(data.session); }
      } catch {
        if (active) setError("Account sign-in is unavailable. Please try again later.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void setup();
    return () => { active = false; unsubscribe?.(); };
  }, []);

  const openAuth = useCallback(() => setMode("sign-in"), []);
  const signOut = useCallback(async () => {
    if (!client) return;
    const { error: signOutError } = await client.auth.signOut();
    if (signOutError) throw signOutError;
  }, [client]);

  return <AuthContext.Provider value={{ client, session, loading, error, openAuth, signOut }}>
    {children}
    {client && mode && <AuthModal client={client} mode={mode} onModeChange={setMode} onClose={() => setMode(null)} />}
  </AuthContext.Provider>;
}
