import { connection } from "next/server";
import { getProject, getTodoistConfig, getWorkflow, updateProject } from "@/lib/db";
import { appOrigin, fail } from "@/lib/http";
import * as td from "@/lib/todoist";
import type { TodoistLink } from "@/lib/types";

type Ctx = RouteContext<"/api/projects/[id]/todoist">;

/** Estado del vídeo en Todoist; de paso trae lo que haya cambiado allí. */
export async function GET(_req: Request, ctx: Ctx) {
  await connection();
  try {
    return Response.json(await td.syncProject((await ctx.params).id));
  } catch (e) {
    return fail(e);
  }
}

type Action =
  | { action: "link"; cardId?: string; createCard?: boolean; mode: TodoistLink["mode"]; subprojectId?: string; createSubproject?: boolean }
  | { action: "unlink" }
  | { action: "createTask"; content: string; due_string?: string; section_id?: string; priority?: number }
  | { action: "toggle"; taskId: string; done: boolean }
  | { action: "pushChecklist" }
  | { action: "completeCard" };

export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const p = getProject(id);
  if (!p) return Response.json({ error: "No existe el vídeo" }, { status: 404 });
  const origin = appOrigin(req);
  try {
    const body = (await req.json()) as Action;
    const cfg = getTodoistConfig();
    switch (body.action) {
      case "link": {
        if (!cfg.boardProjectId) throw new td.TodoistError("Elige el tablero de YouTube en Ajustes");
        let cardId = body.cardId;
        if (!cardId && body.createCard) {
          const card = await td.createTask({
            content: p.title,
            description: `YTBoard: ${origin}/p/${p.id}`,
            project_id: cfg.boardProjectId,
            section_id: cfg.sectionMap[p.stage],
          });
          cardId = card.id;
        }
        let subprojectId = body.mode === "subproject" ? body.subprojectId : undefined;
        let subprojectName: string | undefined;
        if (body.mode === "subproject" && !subprojectId && body.createSubproject) {
          const sp = await td.createProject({ name: p.title, parent_id: cfg.boardProjectId, color: "red" });
          // El subproyecto nace con una sección por fase, como los ensayos del canal.
          for (const [i, s] of getWorkflow().stages.entries()) {
            await td.createSection({ name: `${String(i + 1).padStart(2, "0")} · ${s.label}`, project_id: sp.id });
          }
          subprojectId = sp.id;
          subprojectName = sp.name;
        } else if (subprojectId) {
          subprojectName = (await td.listProjects()).find((x) => x.id === subprojectId)?.name;
        }
        updateProject(p.id, {
          todoist: { cardId, mode: body.mode, subprojectId, subprojectName, taskMap: p.todoist?.taskMap ?? {} },
        });
        if (cardId && !body.createCard) await td.pushStage(getProject(p.id)!).catch(() => {});
        break;
      }
      case "unlink":
        updateProject(p.id, { todoist: undefined });
        break;
      case "createTask": {
        const link = p.todoist;
        if (!link) throw new td.TodoistError("Vincula antes el vídeo con Todoist");
        if (!body.content?.trim()) throw new td.TodoistError("Escribe la tarea");
        const inSub = link.mode === "subproject" && link.subprojectId;
        if (!inSub && !link.cardId) throw new td.TodoistError("El vídeo no tiene tarjeta en Todoist");
        await td.createTask({
          content: body.content.trim(),
          due_string: body.due_string?.trim() || undefined,
          priority: body.priority,
          description: `YTBoard: ${origin}/p/${p.id}`,
          ...(inSub ? { project_id: link.subprojectId, section_id: body.section_id || undefined } : { parent_id: link.cardId }),
        });
        break;
      }
      case "toggle": {
        await (body.done ? td.closeTask(body.taskId) : td.reopenTask(body.taskId));
        const key = Object.entries(p.todoist?.taskMap ?? {}).find(([, t]) => t === body.taskId)?.[0];
        if (key) updateProject(p.id, { checks: { ...p.checks, [key]: body.done } });
        break;
      }
      case "pushChecklist": {
        const created = await td.pushChecklist(p, origin);
        return Response.json({ ...(await td.syncProject(p.id)), created });
      }
      case "completeCard":
        if (!p.todoist?.cardId) throw new td.TodoistError("El vídeo no tiene tarjeta");
        await td.closeTask(p.todoist.cardId);
        break;
      default:
        throw new td.TodoistError("Acción desconocida");
    }
    return Response.json(await td.syncProject(p.id));
  } catch (e) {
    return fail(e);
  }
}
