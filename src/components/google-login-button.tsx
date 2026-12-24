"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type GoogleLoginButtonProps = {
  configured: boolean;
};

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
      <path
        fill="#4285F4"
        d="M21.35 12.18c0-.64-.06-1.25-.17-1.84H12v3.48h5.25a4.5 4.5 0 0 1-1.95 2.95v2.26h3.16c1.85-1.7 2.89-4.22 2.89-6.85Z"
      />
      <path
        fill="#34A853"
        d="M12 21.7c2.64 0 4.86-.88 6.47-2.38l-3.16-2.55c-.88.59-2 .94-3.31.94-2.55 0-4.71-1.72-5.49-4.04H3.25v2.62A9.77 9.77 0 0 0 12 21.7Z"
      />
      <path
        fill="#FBBC05"
        d="M6.51 13.67A5.88 5.88 0 0 1 6.2 12c0-.58.11-1.14.31-1.67V7.71H3.25A9.77 9.77 0 0 0 2.22 12c0 1.55.37 3.01 1.03 4.29l3.26-2.62Z"
      />
      <path
        fill="#EA4335"
        d="M12 6.29c1.44 0 2.73.49 3.75 1.46l2.81-2.82A9.43 9.43 0 0 0 12 2.3a9.77 9.77 0 0 0-8.75 5.41l3.26 2.62C7.29 8.01 9.45 6.29 12 6.29Z"
      />
    </svg>
  );
}

export function GoogleLoginButton({ configured }: GoogleLoginButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin() {
    if (!configured) return;
    setLoading(true);
    setError("");

    try {
      const supabase = createClient();
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            prompt: "select_account",
          },
        },
      });

      if (oauthError) throw oauthError;
    } catch {
      setLoading(false);
      setError("No pudimos abrir Google. Probá nuevamente.");
    }
  }

  return (
    <div className="login-action">
      <button
        type="button"
        className="button button-google"
        onClick={handleLogin}
        disabled={!configured || loading}
      >
        <GoogleMark />
        {loading ? "Abriendo Google…" : "Continuar con Google"}
        <ArrowRight size={18} aria-hidden="true" />
      </button>
      {!configured && (
        <p className="setup-note" role="status">
          La conexión con Supabase todavía no está configurada.
        </p>
      )}
      {error && (
        <p className="inline-alert" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
