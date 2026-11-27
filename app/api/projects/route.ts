import { connection } from "next/server";
import { createProject, listProjects } from "@/lib/db";

export async function GET() {
  await connection();
  return Response.json(listProjects());
}

export async function POST(req: Request) {
  const body = (await req.json()) as { title?: string; format?: "largo" | "short"; stage?: string; kind?: "ensayo" | "ligero" };
  return Response.json(createProject({ title: body.title ?? "", format: body.format, stage: body.stage, kind: body.kind }), { status: 201 });
}
