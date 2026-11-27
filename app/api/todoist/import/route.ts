import { createProject, getTodoistConfig, getWorkflow, linkedCardIds } from "@/lib/db";
import { fail } from "@/lib/http";
import { boardCards } from "@/lib/todoist";

/** Crea en YTBoard un vídeo por cada tarjeta elegida del tablero de YouTube, ya vinculada. */
export async function POST(req: Request) {
  try {
    const { cardIds } = (await req.json()) as { cardIds: string[] };
    const board = await boardCards(linkedCardIds());
    const cfg = getTodoistConfig();
    const wf = getWorkflow();
    const created = [];
    for (const card of board.cards.filter((c) => cardIds.includes(c.id) && !c.linked)) {
      const stage = wf.stages.find((s) => card.sectionId && cfg.sectionMap[s.id] === card.sectionId)?.id;
      created.push(
        createProject({
          title: card.content,
          stage,
          todoist: card.subproject
            ? { cardId: card.id, mode: "subproject", subprojectId: card.subproject.id, subprojectName: card.subproject.name, taskMap: {} }
            : { cardId: card.id, mode: "subtasks", taskMap: {} },
        }),
      );
    }
    return Response.json({ created: created.map((p) => ({ id: p.id, title: p.title })) }, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
