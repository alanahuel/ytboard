import { connection } from "next/server";
import { getPlanning, getTodoistConfig, savePlanning, setSetting } from "@/lib/db";
import type { Planning } from "@/lib/planning";
import { fail } from "@/lib/http";
import { vaultStats } from "@/lib/obsidian";
import { listProjects, saveToken, todoistConfigured } from "@/lib/todoist";
import type { TodoistConfig } from "@/lib/types";

export async function GET() {
  await connection();
  return Response.json({
    todoist: { configured: todoistConfigured(), fromEnv: Boolean(process.env.TODOIST_API_TOKEN), config: getTodoistConfig() },
    obsidian: vaultStats(),
    planning: getPlanning(),
  });
}

/** El token nunca vuelve al navegador: solo se guarda y se comprueba. */
export async function PUT(req: Request) {
  try {
    const body = (await req.json()) as {
      todoistToken?: string | null;
      todoist?: Partial<TodoistConfig>;
      obsidianVault?: string | null;
      planning?: Partial<Planning>;
    };
    if (body.planning) savePlanning(body.planning);
    if (body.todoistToken !== undefined) {
      saveToken(body.todoistToken);
      if (body.todoistToken) await listProjects(); // valida el token
    }
    if (body.todoist) {
      const cfg = { ...getTodoistConfig(), ...body.todoist };
      cfg.sectionMap = Object.fromEntries(Object.entries(cfg.sectionMap ?? {}).filter(([, v]) => typeof v === "string" && v));
      setSetting("todoist", cfg);
    }
    if (body.obsidianVault !== undefined) setSetting("obsidian.vault", body.obsidianVault?.trim() || null);
    return GET();
  } catch (e) {
    if (e instanceof Error && /token/i.test(e.message)) saveToken(null);
    return fail(e);
  }
}
