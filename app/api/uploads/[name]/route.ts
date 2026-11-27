import { readFile } from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";
import { DATA_DIR } from "@/lib/db";

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

export async function GET(_req: Request, ctx: RouteContext<"/api/uploads/[name]">) {
  await connection();
  const { name } = await ctx.params;
  // Solo nombres generados por POST /api/uploads: nada de rutas relativas.
  const m = name.match(/^[a-f0-9-]{16}\.(png|jpg|webp|gif)$/);
  if (!m) return new Response("Not found", { status: 404 });
  try {
    const body = await readFile(path.join(DATA_DIR, "uploads", name));
    return new Response(body, {
      headers: { "Content-Type": MIME[m[1]], "Cache-Control": "private, max-age=31536000, immutable" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
