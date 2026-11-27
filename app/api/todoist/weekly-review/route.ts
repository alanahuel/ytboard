import { getPlanning, getTodoistConfig } from "@/lib/db";
import { appOrigin, fail } from "@/lib/http";
import { createTask, TodoistError } from "@/lib/todoist";
import { WEEKDAYS } from "@/lib/planning";

/**
 * Crea (una vez) la tarea recurrente de revisión semanal del tablero en Todoist,
 * el día anterior al de publicación, con el enlace a las métricas de YTBoard.
 */
export async function POST(req: Request) {
  try {
    const cfg = getTodoistConfig();
    if (!cfg.boardProjectId) throw new TodoistError("Elige el tablero de YouTube en Ajustes");
    const day = WEEKDAYS[(getPlanning().weekday + 5) % 7];
    const t = await createTask({
      content: "Revisión semanal del tablero de YouTube (10 min)",
      description: `Calendario y métricas: ${appOrigin(req)}/metricas\nRevisar qué sale esta semana, qué va en riesgo y qué entra en recámara.`,
      project_id: cfg.boardProjectId,
      due_string: `every ${["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"][WEEKDAYS.indexOf(day)]}`,
      labels: ["ytboard"],
    });
    return Response.json({ id: t.id, day }, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
