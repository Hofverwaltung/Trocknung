import { withUserOrIngest, json } from "@/lib/guard";
import { deleteMoistureSample, updateMoistureSample } from "@/lib/moisture";
import { readJson } from "@/lib/http";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return withUserOrIngest(request, async () => {
    const { id } = await context.params;
    const body = await readJson(request);
    return json({ sample: await updateMoistureSample(id, body) });
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return withUserOrIngest(request, async () => {
    const { id } = await context.params;
    await deleteMoistureSample(id);
    return json({ ok: true });
  });
}
