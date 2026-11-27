import { connection } from "next/server";
import { deleteProject, getProject, updateProject, type ProjectPatch } from "@/lib/db";
import { pushChecks, pushPublishDate, pushStage } from "@/lib/todoist";

export async function GET(_req: Request, ctx: RouteContext<"/api/projects/[id]">) {
  await connection();
  const p = getProject((await ctx.params).id);
  return p ? Response.json(p) : Response.json({ error: "not found" }, { status: 404 });
}

/**
 * Guarda cambios del vídeo. Si cambia la fase o la checklist y el vídeo está vinculado
 * a Todoist, se refleja allí (mover la tarjeta, cerrar/reabrir tareas). Un fallo de
 * Todoist no impide guardar: vuelve como aviso.
 */
export async function PATCH(req: Request, ctx: RouteContext<"/api/projects/[id]">) {
  const id = (await ctx.params).id;
  const before = getProject(id);
  const patch = (await req.json()) as ProjectPatch;
  // El vínculo con Todoist solo se cambia desde su propia ruta.
  delete patch.todoist;
  const p = updateProject(id, patch);
  if (!before || !p) return Response.json({ error: "not found" }, { status: 404 });
  let todoistWarning: string | undefined;
  try {
    if (p.stage !== before.stage) await pushStage(p);
    if (patch.checks) await pushChecks(p, before.checks);
    if (p.publishDate !== before.publishDate) await pushPublishDate(p);
  } catch (e) {
    todoistWarning = e instanceof Error ? e.message : String(e);
  }
  return Response.json({ ...p, todoistWarning });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/projects/[id]">) {
  deleteProject((await ctx.params).id);
  return new Response(null, { status: 204 });
}
