import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "./db";
import { cookieValue, SESSION_COOKIE, verifySession } from "./session-token";

export { SESSION_COOKIE, SESSION_MAX_AGE, sessionCookie, signSession, verifySession } from "./session-token";

const attempts = new Map<string, { count: number; resetAt: number }>();

function published(): boolean {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}

function safeEqual(left: string, right: string): boolean {
  const a = createHash("sha256").update(left).digest();
  const b = createHash("sha256").update(right).digest();
  return timingSafeEqual(a, b);
}

type Runtime = {
  sessionSecret: string;
  localLoginPassword: string;
  localIngestToken: string;
};

async function runtimeRow(): Promise<Runtime> {
  const existing = await sql<{
    session_secret: string;
    local_login_password: string | null;
    local_ingest_token: string | null;
  }>("select session_secret, local_login_password, local_ingest_token from app_runtime where id = 1");
  if (existing[0]?.session_secret) {
    return {
      sessionSecret: existing[0].session_secret,
      localLoginPassword: existing[0].local_login_password ?? "",
      localIngestToken: existing[0].local_ingest_token ?? "",
    };
  }
  const sessionSecret = randomBytes(32).toString("base64url");
  const localLoginPassword = published() ? null : randomBytes(18).toString("base64url");
  const localIngestToken = published() ? null : randomBytes(24).toString("base64url");
  await sql(
    `insert into app_runtime (id, session_secret, local_login_password, local_ingest_token)
     values (1, $1, $2, $3)
     on conflict (id) do nothing`,
    [sessionSecret, localLoginPassword, localIngestToken],
  );
  const stored = await sql<{
    session_secret: string;
    local_login_password: string | null;
    local_ingest_token: string | null;
  }>("select session_secret, local_login_password, local_ingest_token from app_runtime where id = 1");
  return {
    sessionSecret: stored[0]?.session_secret ?? sessionSecret,
    localLoginPassword: stored[0]?.local_login_password ?? localLoginPassword ?? "",
    localIngestToken: stored[0]?.local_ingest_token ?? localIngestToken ?? "",
  };
}

export async function sessionSecret(): Promise<string> {
  return (await runtimeRow()).sessionSecret;
}

function envLoginPasswords(): string[] {
  const values = [process.env.APP_LOGIN_PASSWORD, process.env.TROCKNUNG_LOGIN_PASSWORD]
    .map((value) => value?.trim() ?? "")
    .filter(Boolean);
  return [...new Set(values)];
}

export async function expectedLoginPasswords(): Promise<string[]> {
  const fromEnv = envLoginPasswords();
  if (fromEnv.length > 0) return fromEnv;
  if (published()) return [];
  const local = (await runtimeRow()).localLoginPassword.trim();
  return local ? [local] : [];
}

export async function expectedLoginPassword(): Promise<string> {
  return (await expectedLoginPasswords())[0] ?? "";
}

export async function expectedIngestToken(): Promise<string> {
  const fromEnv = process.env.TROCKNUNG_INGEST_TOKEN?.trim() ?? "";
  if (fromEnv) return fromEnv;
  if (published()) return "";
  return (await runtimeRow()).localIngestToken;
}

export async function loginConfigured(): Promise<boolean> {
  return (await expectedLoginPasswords()).length > 0;
}

export async function ingestConfigured(): Promise<boolean> {
  return (await expectedIngestToken()) !== "";
}

export async function passwordMatches(given: string): Promise<boolean> {
  const candidate = given.trim();
  if (!candidate) return false;
  const expected = await expectedLoginPasswords();
  if (expected.length === 0) return false;
  let matched = false;
  for (const password of expected) {
    matched = safeEqual(candidate, password) || matched;
  }
  return matched;
}

export async function ingestTokenMatches(given: string): Promise<boolean> {
  const expected = await expectedIngestToken();
  if (!expected || !given) return false;
  return safeEqual(given, expected);
}

export function ingestTokenFromRequest(request: Request): string {
  const apiKey = request.headers.get("x-api-key")?.trim() ?? "";
  if (apiKey) return apiKey;
  return request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
}

export async function cookieHeaderHasSession(header: string | null): Promise<boolean> {
  const token = cookieValue(header, SESSION_COOKIE);
  if (!token) return false;
  return verifySession(token, await sessionSecret());
}

export function loginClientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "local";
}

export function loginAllowed(key: string, now = Date.now()): boolean {
  const current = attempts.get(key);
  if (!current || current.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (current.count >= 8) return false;
  current.count += 1;
  return true;
}

export function loginSucceeded(key: string): void {
  attempts.delete(key);
}

const ingestHits = new Map<string, { count: number; resetAt: number }>();

export function ingestAllowed(key: string, now = Date.now()): boolean {
  const current = ingestHits.get(key);
  if (!current || current.resetAt <= now) {
    ingestHits.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (current.count >= 120) return false;
  current.count += 1;
  return true;
}
