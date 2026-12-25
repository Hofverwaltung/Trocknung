import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_EXACT = new Set(["/login", "/api/health", "/api/auth/login", "/api/auth/logout"]);

function isPublic(request: NextRequest): boolean {
  const path = request.nextUrl.pathname;
  if (PUBLIC_EXACT.has(path)) return true;
  if (path === "/api/readings" && request.method === "POST") return true;
  if (path.startsWith("/_next/") || path === "/icon.svg" || path === "/og.jpg") return true;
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
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
