import { withUserOrIngest, json } from "@/lib/guard";
import { deleteMovement, updateMovement } from "@/lib/movements";
import { readJson } from "@/lib/http";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return withUserOrIngest(request, async () => {
    const { id } = await context.params;
    const body = await readJson(request);
    return json({ movement: await updateMovement(id, body) });
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return withUserOrIngest(request, async () => {
    const { id } = await context.params;
    await deleteMovement(id);
    return json({ ok: true });
  });
}
