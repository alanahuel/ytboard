import { connection } from "next/server";
import { fail } from "@/lib/http";
import { listSections } from "@/lib/todoist";

export async function GET(req: Request) {
  await connection();
  const id = new URL(req.url).searchParams.get("project_id");
  if (!id) return Response.json({ error: "Falta project_id" }, { status: 400 });
  try {
    return Response.json(await listSections(id));
  } catch (e) {
    return fail(e);
  }
}
