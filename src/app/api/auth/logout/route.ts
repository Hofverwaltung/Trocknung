import { json } from "@/lib/http";
import { sessionCookie } from "@/lib/session";

export async function POST(request: Request) {
  const response = json({ ok: true });
  response.headers.set("set-cookie", sessionCookie("", request, true));
  return response;
}
