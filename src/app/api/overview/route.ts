import { withUser, json } from "@/lib/guard";
import { overview } from "@/lib/store";

export async function GET(request: Request) {
  return withUser(request, async () => json(await overview()));
}
