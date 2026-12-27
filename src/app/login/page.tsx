import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { pageAuthenticated } from "@/lib/guard";
import { loginConfigured } from "@/lib/session";
import { runWithSchema } from "@/lib/db";

export const metadata = { title: "Anmeldung" };

function safeNext(value: string | string[] | undefined): string {
  const next = Array.isArray(value) ? value[0] : value;
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/login")) return "/";
  return next;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const next = safeNext((await searchParams).next);
  const signedIn = await runWithSchema("production", () => pageAuthenticated());
  if (signedIn) redirect(next);
  const configured = await runWithSchema("production", () => loginConfigured());
  return (
    <div className="signed-out">
      <section className="panel login-panel">
        <p className="login-kicker">Trocknungsanlage</p>
        <h1>Trocknung</h1>
        <p className="lede">Melden Sie sich an, um den Stromverbrauch zu sehen.</p>
        {configured ? (
          <>
            <p className="lede" style={{ marginTop: "0.75rem" }}>
              Verwenden Sie das Passwort aus Apps &gt; App Secrets: <strong>APP_LOGIN_PASSWORD</strong> oder{" "}
              <strong>TROCKNUNG_LOGIN_PASSWORD</strong>.
            </p>
            <LoginForm nextPath={next} />
          </>
        ) : (
          <p className="notice bad" style={{ marginTop: "1rem" }}>
            Die Anmeldung ist noch nicht eingerichtet. Hinterlegen Sie APP_LOGIN_PASSWORD oder TROCKNUNG_LOGIN_PASSWORD
            unter Apps &gt; App Secrets.
          </p>
        )}
      </section>
    </div>
  );
}
