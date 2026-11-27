import { connection } from "next/server";
import { fail } from "@/lib/http";
import { listProjects, suggestBoards } from "@/lib/todoist";

export async function GET() {
  await connection();
  try {
    const projects = await listProjects();
    return Response.json({ projects, suggested: suggestBoards(projects).map((p) => p.id) });
  } catch (e) {
    return fail(e);
  }
}
