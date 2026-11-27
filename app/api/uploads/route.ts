import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DATA_DIR, newId } from "@/lib/db";

const TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};
const MAX = 15 * 1024 * 1024;

/** Sube una imagen para la pizarra (pegar o arrastrar). Se guarda en <datos>/uploads. */
export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Falta el archivo" }, { status: 400 });
  const ext = TYPES[file.type];
  if (!ext) return Response.json({ error: "Solo imágenes PNG, JPG, WebP o GIF" }, { status: 415 });
  if (file.size > MAX) return Response.json({ error: "La imagen pasa de 15 MB" }, { status: 413 });
  const dir = path.join(DATA_DIR, "uploads");
  mkdirSync(dir, { recursive: true });
  const name = `${newId()}${newId()}.${ext}`;
  writeFileSync(path.join(dir, name), Buffer.from(await file.arrayBuffer()));
  return Response.json({ url: `/api/uploads/${name}` }, { status: 201 });
}
