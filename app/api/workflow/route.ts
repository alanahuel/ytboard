import { connection } from "next/server";
import { getWorkflow, saveWorkflow } from "@/lib/db";
import { fail } from "@/lib/http";

export async function GET() {
  await connection();
  return Response.json(getWorkflow());
}

/** Guarda el flujo. `moveTo` dice adónde van los vídeos de las fases que se eliminan. */
export async function PUT(req: Request) {
  try {
    const { workflow, moveTo } = (await req.json()) as { workflow: unknown; moveTo?: Record<string, string> };
    return Response.json(saveWorkflow(workflow, moveTo));
  } catch (e) {
    return fail(e);
  }
}
