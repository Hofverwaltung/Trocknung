import { withUser, json } from "@/lib/guard";
import { series } from "@/lib/store";

export async function GET(request: Request) {
  return withUser(request, async () => {
    const url = new URL(request.url);
    const data = await series(
      url.searchParams.get("period") ?? "heute",
      new Date(),
      url.searchParams.get("from"),
      url.searchParams.get("to"),
    );
    return json(data);
  });
}
