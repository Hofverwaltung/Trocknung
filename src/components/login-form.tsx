"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function LoginForm({ nextPath = "/" }: { nextPath?: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  return (
    <form
      className="login-form"
      onSubmit={(event) => {
        event.preventDefault();
        const password = String(new FormData(event.currentTarget).get("password") ?? "").trim();
        setPending(true);
        setError("");
        void fetch("/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ password }),
        })
          .then(async (response) => {
            const data = (await response.json().catch(() => ({}))) as { error?: string };
            if (!response.ok) throw new Error(data.error || "Anmeldung fehlgeschlagen.");
            router.replace(nextPath);
            router.refresh();
          })
          .catch((caught: unknown) => {
            setError(caught instanceof Error ? caught.message : "Anmeldung fehlgeschlagen.");
          })
          .finally(() => setPending(false));
      }}
    >
      <label>
        Passwort
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error ? <p className="notice bad">{error}</p> : null}
      <button className="btn primary" disabled={pending} type="submit">
        Anmelden
      </button>
    </form>
  );
}
