import { deleteIdea, promoteIdea } from "@/lib/db";

/** POST = convertir la idea en vídeo. */
export async function POST(_req: Request, ctx: RouteContext<"/api/ideas/[id]">) {
  const p = promoteIdea((await ctx.params).id);
  return p ? Response.json(p, { status: 201 }) : Response.json({ error: "not found" }, { status: 404 });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/ideas/[id]">) {
  deleteIdea((await ctx.params).id);
  return new Response(null, { status: 204 });
}
