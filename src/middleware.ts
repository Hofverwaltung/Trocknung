import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_EXACT = new Set(["/login", "/api/health", "/api/auth/login", "/api/auth/logout"]);

function hasApiCredential(request: NextRequest): boolean {
  const authorization = request.headers.get("authorization") ?? "";
  const apiKey = request.headers.get("x-api-key") ?? "";
  return /^Bearer\s+\S+/i.test(authorization) || apiKey.trim() !== "";
}

function isMovementApi(path: string): boolean {
  return (
    path === "/api/power-events" ||
    path === "/api/movements" ||
    path.startsWith("/api/movements/") ||
    path === "/api/stats/energy-per-tonne" ||
    path === "/api/moisture-samples" ||
    path.startsWith("/api/moisture-samples/")
  );
}

function isPublic(request: NextRequest): boolean {
  const path = request.nextUrl.pathname;
  if (PUBLIC_EXACT.has(path)) return true;
  if (path === "/api/readings" && request.method === "POST") return true;
  if (isMovementApi(path) && hasApiCredential(request)) return true;
  if (
    path.startsWith("/_next/") ||
    path === "/icon.svg" ||
    path === "/og.jpg" ||
    path === "/lagermeister-manifest.webmanifest" ||
    path === "/lagermeister-sw.js" ||
    path === "/lagermeister-icon-192.png" ||
    path === "/lagermeister-icon-512.png"
  ) {
    return true;
  }
  return false;
}

export function middleware(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", request.nextUrl.pathname);
  if (isPublic(request) || request.cookies.get("trocknung_session")?.value) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: "Anmeldung erforderlich." },
      { status: 401, headers: { "cache-control": "private, no-store" } },
    );
  }
  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = "";
  if (request.nextUrl.pathname === "/lagermeister" || request.nextUrl.pathname.startsWith("/lagermeister/")) {
    login.searchParams.set("next", "/lagermeister");
  }
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
