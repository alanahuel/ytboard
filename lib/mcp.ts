import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import * as store from "./db";
import { SCENE_KIND_IDS, SCENE_KINDS } from "./method";
import { readNote, searchNotes } from "./obsidian";
import * as td from "./todoist";
import type { Project } from "./types";
import { stageIn } from "./workflow";
import { KIND_LABEL, STATUS_LABEL, calendar, computeStats, estimator, fmtDays, planVideo, ymd } from "./planning";

const json = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });
const fail = (msg: string) => ({ content: [{ type: "text" as const, text: msg }], isError: true });

/** Vista del proyecto para un agente: sin el lienzo completo, que es ruido. */
function agentView(p: Project) {
  const wf = store.getWorkflow();
  const stage = stageIn(wf, p.stage);
  const guide = stage.guide;
  return {
    id: p.id,
    title: p.title,
    format: p.format,
    stage: p.stage,
    stageLabel: stage.label,
    references: p.references,
    researchNotes: p.notes,
    todoist: p.todoist ? { mode: p.todoist.mode, card: !!p.todoist.cardId, subproject: p.todoist.subprojectName } : null,
    script: p.script,
    pendingChecklist: guide.checklist.filter((_, i) => !p.checks[`${p.stage}:${i}`]),
    guide: { title: guide.title, principle: guide.principle, questions: guide.questions },
    boardNotes: p.board.nodes
      .filter((n) => n.type === "sticky")
      .map((n) => String(n.data.text ?? ""))
      .filter(Boolean),
  };
}

function describeProject(p: Project) {
  return `Proyecto «${p.title}» (id ${p.id}), fase actual: ${p.stage}.\n\n${JSON.stringify(agentView(p), null, 2)}`;
}

export function createMcpServer(appUrl: string) {
  const server = new McpServer(
    { name: "ytboard", version: "0.1.0" },
    {
      instructions:
        "YTBoard es el tablero creativo del usuario para planificar vídeos de YouTube. Su flujo de fases es editable (get_method); por defecto sigue el método de 4 guiones: narrativo, técnico (plano/diálogo/efecto antes de grabar), imaginario visual y factores de retención (hook, necesidad, CTA) más marca personal. Está conectado al sistema del usuario: Todoist guarda las acciones (todoist_tasks, todoist_add_task, todoist_complete_task) y Obsidian el conocimiento (search_notes, read_note, link_note). No dupliques notas en Todoist ni acciones en las notas. Respeta la voz del creador y pregunta antes de decidir por él.",
    },
  );

  server.registerTool(
    "get_method",
    {
      title: "Flujo y método",
      description: "Fases del flujo de trabajo del usuario (editable) con su guía, preguntas y checklist, y el código de colores de escenas.",
    },
    async () => json({ stages: store.getWorkflow().stages, sceneKinds: SCENE_KINDS }),
  );

  server.registerTool(
    "list_projects",
    { title: "Listar vídeos", description: "Lista los proyectos de vídeo con su fase y progreso." },
    async () => json(store.listProjects()),
  );

  server.registerTool(
    "get_project",
    {
      title: "Ver vídeo",
      description: "Devuelve el guion completo, la guía de la fase actual, lo pendiente y las notas del lienzo.",
      inputSchema: { project_id: z.string() },
    },
    async ({ project_id }) => {
      const p = store.getProject(project_id);
      return p ? json(agentView(p)) : fail(`No existe el proyecto ${project_id}`);
    },
  );

  server.registerTool(
    "create_project",
    {
      title: "Crear vídeo",
      description: "Crea un proyecto de vídeo con su lienzo de plantilla.",
      inputSchema: {
        title: z.string(),
        format: z.enum(["largo", "short"]).optional(),
        kind: z.enum(["ensayo", "ligero"]).optional().describe("ensayo = con investigación; ligero = corto"),
        narrative: z.string().optional().describe("Historia inicial, si ya existe"),
      },
    },
    async (args) => json(agentView(store.createProject(args))),
  );

  server.registerTool(
    "update_project",
    {
      title: "Actualizar vídeo",
      description: "Cambia título, formato, fase del kanban o referencias (URLs) del vídeo.",
      inputSchema: {
        project_id: z.string(),
        title: z.string().optional(),
        format: z.enum(["largo", "short"]).optional(),
        stage: z.string().optional().describe("id de una fase de get_method"),
        references: z.array(z.string()).optional(),
      },
    },
    async ({ project_id, ...patch }) => {
      const p = store.updateProject(project_id, patch);
      return p ? json(agentView(p)) : fail(`No existe el proyecto ${project_id}`);
    },
  );

  server.registerTool(
    "update_script",
    {
      title: "Escribir en el guion",
      description:
        "Actualiza campos del guion: narrative (historia), hook, need (necesidad), cta, brandMoments (marca personal), montage (guion de montaje). Solo cambia los campos enviados.",
      inputSchema: {
        project_id: z.string(),
        narrative: z.string().optional(),
        hook: z.string().optional(),
        need: z.string().optional(),
        cta: z.string().optional(),
        brandMoments: z.string().optional(),
        montage: z.string().optional(),
      },
    },
    async ({ project_id, ...script }) => {
      const p = store.updateProject(project_id, { script });
      return p ? json(p.script) : fail(`No existe el proyecto ${project_id}`);
    },
  );

  const sceneShape = {
    kind: z.enum(SCENE_KIND_IDS).describe("camara=azul, otros=rojo, voz_off=amarillo, detalle=blanco"),
    shot: z.string().describe("Plano, p. ej. «general contrapicado tumbado en el sofá»"),
    dialogue: z.string(),
    effect: z.string().describe("Efecto o transición bajo la escena"),
    music: z.string(),
    resources: z.string().describe("Recursos a grabar"),
  };

  server.registerTool(
    "add_scene",
    {
      title: "Añadir escena",
      description: "Añade una escena al guion técnico (al final o en la posición index).",
      inputSchema: {
        project_id: z.string(),
        index: z.number().int().optional(),
        kind: sceneShape.kind,
        dialogue: sceneShape.dialogue,
        shot: sceneShape.shot.optional(),
        effect: sceneShape.effect.optional(),
        music: sceneShape.music.optional(),
        resources: sceneShape.resources.optional(),
      },
    },
    async ({ project_id, index, kind, dialogue, shot, effect, music, resources }) => {
      const p = store.addScene(
        project_id,
        { kind, dialogue, shot: shot ?? "", effect: effect ?? "", music: music ?? "", resources: resources ?? "" },
        index,
      );
      return p ? json(p.script.scenes) : fail(`No existe el proyecto ${project_id}`);
    },
  );

  server.registerTool(
    "update_scene",
    {
      title: "Editar escena",
      description: "Edita campos de una escena existente.",
      inputSchema: {
        project_id: z.string(),
        scene_id: z.string(),
        kind: sceneShape.kind.optional(),
        shot: z.string().optional(),
        dialogue: z.string().optional(),
        effect: z.string().optional(),
        music: z.string().optional(),
        resources: z.string().optional(),
      },
    },
    async ({ project_id, scene_id, ...patch }) => {
      const p = store.updateScene(project_id, scene_id, patch);
      return p ? json(p.script.scenes) : fail("Proyecto o escena no encontrados");
    },
  );

  server.registerTool(
    "delete_scene",
    {
      title: "Borrar escena",
      description: "Elimina una escena del guion técnico.",
      inputSchema: { project_id: z.string(), scene_id: z.string() },
      annotations: { destructiveHint: true },
    },
    async ({ project_id, scene_id }) => {
      const p = store.deleteScene(project_id, scene_id);
      return p ? json(p.script.scenes) : fail(`No existe el proyecto ${project_id}`);
    },
  );

  server.registerTool(
    "add_board_note",
    {
      title: "Nota en el lienzo",
      description: "Añade una nota adhesiva al lienzo del vídeo, opcionalmente dentro del marco de una fase.",
      inputSchema: {
        project_id: z.string(),
        text: z.string(),
        color: z.enum(["yellow", "pink", "blue", "green", "purple"]).optional(),
        frame: z.enum(["narrativo", "tecnico", "visual", "retencion"]).optional(),
      },
    },
    async ({ project_id, text, color, frame }) => {
      const p = store.addBoardNote(project_id, text, color, frame);
      return p ? json({ ok: true, url: `${appUrl}/p/${p.id}` }) : fail(`No existe el proyecto ${project_id}`);
    },
  );

  server.registerTool(
    "list_ideas",
    { title: "Bandeja de ideas", description: "Lista las ideas sin convertir en vídeo." },
    async () => json(store.listIdeas()),
  );

  server.registerTool(
    "add_idea",
    { title: "Apuntar idea", description: "Apunta una idea en la bandeja.", inputSchema: { text: z.string() } },
    async ({ text }) => json(store.addIdea(text)),
  );

  server.registerTool(
    "promote_idea",
    {
      title: "Idea → vídeo",
      description: "Convierte una idea de la bandeja en proyecto de vídeo (fase guion narrativo).",
      inputSchema: { idea_id: z.string() },
    },
    async ({ idea_id }) => {
      const p = store.promoteIdea(idea_id);
      return p ? json(agentView(p)) : fail(`No existe la idea ${idea_id}`);
    },
  );

  const tdTool = async (fn: () => Promise<unknown>) => {
    try {
      return json(await fn());
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
  };

  server.registerTool(
    "todoist_tasks",
    {
      title: "Tareas del vídeo en Todoist",
      description:
        "Sincroniza y devuelve la tarjeta del vídeo en el tablero de YouTube de Todoist, sus acciones pendientes y las completadas (90 días). Trae a YTBoard lo cambiado en Todoist.",
      inputSchema: { project_id: z.string() },
      annotations: { openWorldHint: true },
    },
    async ({ project_id }) =>
      tdTool(async () => {
        const v = await td.syncProject(project_id);
        const brief = (t: td.TdTask) => ({ id: t.id, content: t.content, due: t.due?.string ?? t.due?.date, section_id: t.section_id });
        return {
          linked: !!v.link,
          card: v.card ? { id: v.card.id, content: v.card.content, section: v.cardSection } : null,
          sections: v.sections.map((s) => ({ id: s.id, name: s.name })),
          pending: v.active.map(brief),
          completed: v.completed.map(brief),
          pulled: v.pulled,
        };
      }),
  );

  server.registerTool(
    "todoist_add_task",
    {
      title: "Crear tarea del vídeo",
      description: "Crea una acción del vídeo en Todoist: subtarea de su tarjeta o tarea de su subproyecto (opcionalmente en una sección).",
      inputSchema: { project_id: z.string(), content: z.string(), due_string: z.string().optional(), section_id: z.string().optional() },
      annotations: { openWorldHint: true },
    },
    async ({ project_id, content, due_string, section_id }) =>
      tdTool(async () => {
        const p = store.getProject(project_id);
        const link = p?.todoist;
        if (!p || !link) throw new Error("El vídeo no está vinculado con Todoist");
        const inSub = link.mode === "subproject" && link.subprojectId;
        if (!inSub && !link.cardId) throw new Error("El vídeo no tiene tarjeta en Todoist");
        const t = await td.createTask({
          content,
          due_string,
          description: `YTBoard: ${appUrl}/p/${p.id}`,
          ...(inSub ? { project_id: link.subprojectId, section_id } : { parent_id: link.cardId }),
        });
        return { id: t.id, content: t.content };
      }),
  );

  server.registerTool(
    "todoist_complete_task",
    {
      title: "Completar o reabrir tarea",
      description: "Completa (done=true) o reabre (done=false) una tarea de Todoist del vídeo; si viene de la checklist, la marca también en YTBoard.",
      inputSchema: { project_id: z.string(), task_id: z.string(), done: z.boolean().default(true) },
      annotations: { openWorldHint: true },
    },
    async ({ project_id, task_id, done }) =>
      tdTool(async () => {
        const p = store.getProject(project_id);
        if (!p) throw new Error(`No existe el proyecto ${project_id}`);
        await (done ? td.closeTask(task_id) : td.reopenTask(task_id));
        const key = Object.entries(p.todoist?.taskMap ?? {}).find(([, t]) => t === task_id)?.[0];
        if (key) store.updateProject(p.id, { checks: { ...p.checks, [key]: done } });
        return { ok: true, checklistItem: key ?? null };
      }),
  );

  server.registerTool(
    "todoist_push_checklist",
    {
      title: "Checklist → Todoist",
      description: "Crea en Todoist una tarea por cada punto de checklist pendiente del vídeo (no duplica las que ya existen).",
      inputSchema: { project_id: z.string() },
      annotations: { openWorldHint: true },
    },
    async ({ project_id }) =>
      tdTool(async () => {
        const p = store.getProject(project_id);
        if (!p) throw new Error(`No existe el proyecto ${project_id}`);
        return { created: await td.pushChecklist(p, appUrl) };
      }),
  );

  server.registerTool(
    "search_notes",
    {
      title: "Buscar en Obsidian",
      description: "Busca notas del vault de Obsidian del usuario por palabras (título, carpeta y contenido). Solo lectura.",
      inputSchema: { query: z.string(), limit: z.number().int().min(1).max(50).optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ query, limit }) => tdTool(async () => searchNotes(query, limit)),
  );

  server.registerTool(
    "read_note",
    {
      title: "Leer nota de Obsidian",
      description: "Lee una nota del vault (ruta relativa devuelta por search_notes o por researchNotes de get_project).",
      inputSchema: { path: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ path }) => tdTool(async () => readNote(path)),
  );

  server.registerTool(
    "link_note",
    {
      title: "Asociar nota al vídeo",
      description: "Asocia una nota de Obsidian a un vídeo como material de investigación (aparece en su pestaña Investigación).",
      inputSchema: { project_id: z.string(), path: z.string() },
    },
    async ({ project_id, path }) =>
      tdTool(async () => {
        const note = readNote(path);
        const p = store.linkNote(project_id, { path: note.path, title: note.title });
        if (!p) throw new Error(`No existe el proyecto ${project_id}`);
        return p.notes;
      }),
  );

  const planSnapshot = () => {
    const wf = store.getWorkflow();
    const planning = store.getPlanning();
    const videos = store.planVideos();
    const est = estimator(wf, videos);
    const plans = videos.map((v) => planVideo(v, wf, est));
    const label = (id?: string) => wf.stages.find((s) => s.id === id)?.label;
    const stats = computeStats(videos, wf, planning);
    return {
      ritmo: planning,
      semanas: calendar(plans, planning, 1, 8).map((w) => ({
        semana: ymd(w.monday),
        huecos: w.slots.map((sl) => ({
          fecha: ymd(sl.date),
          tipo: KIND_LABEL[sl.kind],
          video: sl.video
            ? { id: sl.video.video.id, titulo: sl.video.video.title, fase: label(sl.video.video.stage), deberiaEstarEn: label(sl.video.expectedStage), estado: STATUS_LABEL[sl.video.status] }
            : null,
          sugerencia: sl.suggestion ? { id: sl.suggestion.video.id, titulo: sl.suggestion.video.title, listoHacia: sl.suggestion.eta && ymd(sl.suggestion.eta) } : null,
        })),
      })),
      sinFecha: plans
        .filter((p) => p.status === "sin-fecha" || p.status === "idea")
        .map((p) => ({ id: p.video.id, titulo: p.video.title, tipo: KIND_LABEL[p.video.kind], fase: label(p.video.stage), trabajoRestante: fmtDays(p.remaining), listoHacia: p.eta && ymd(p.eta) })),
      metricas: {
        publicados: stats.publishedCount,
        semanasCumplidas: `${stats.weeksMet}/${stats.weeksCounted}`,
        enCurso: stats.inProgress,
        recamara: stats.buffer,
        diasPorFase: Object.fromEntries(
          (["ensayo", "ligero"] as const).map((k) => [KIND_LABEL[k], stats.stageAvg[k].map((x) => ({ fase: x.stage.label, dias: Math.round(x.est.days * 10) / 10, fuente: x.est.source }))]),
        ),
      },
      consejos: stats.insights,
    };
  };

  server.registerTool(
    "get_plan",
    {
      title: "Calendario editorial y métricas",
      description:
        "Ritmo de publicación, huecos de las próximas semanas con su vídeo (fase actual, fase en la que debería estar, estado), vídeos sin fecha con su fecha estimada de listo, métricas medidas automáticamente y consejos.",
      annotations: { readOnlyHint: true },
    },
    async () => json(planSnapshot()),
  );

  server.registerTool(
    "schedule_video",
    {
      title: "Programar vídeo",
      description: "Pone (o quita, con date vacío) la fecha de publicación de un vídeo y opcionalmente su tipo. La fecha también va a su tarjeta de Todoist como fecha límite.",
      inputSchema: { project_id: z.string(), date: z.string().optional().describe("YYYY-MM-DD; vacío para quitarla"), kind: z.enum(["ensayo", "ligero"]).optional() },
    },
    async ({ project_id, date, kind }) => {
      const p = store.updateProject(project_id, { publishDate: date || null, ...(kind ? { kind } : {}) });
      if (!p) return fail(`No existe el proyecto ${project_id}`);
      await td.pushPublishDate(p).catch(() => {});
      return json({ id: p.id, publishDate: p.publishDate ?? null, kind: p.kind });
    },
  );

  server.registerPrompt(
    "revision-semanal",
    {
      title: "Revisión semanal (10 min)",
      description: "Repasa el calendario editorial, los riesgos y las métricas, y propone los ajustes de la semana.",
    },
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Haz conmigo la revisión semanal del canal (máximo 10 minutos). Usa get_plan y, si hace falta, todoist_tasks de los vídeos programados.\n\n1. Qué sale esta semana y la siguiente, y si llega (compara la fase actual con la que debería tener).\n2. Qué va en riesgo y qué decisión concreta lo desbloquea (mover fecha, recortar alcance, cambiar por un ligero).\n3. Huecos vacíos: propón qué vídeo programar en cada uno según el patrón (ensayo/ligero) y lo que estaría listo.\n4. Métricas: un aprendizaje concreto de los tiempos medidos.\n5. Respeta el límite de vídeos en curso: si hay de más, propón cuál pausar.\n\nNo pasa nada si una semana no se puede: dilo sin dramatismo y replanifica. Antes de programar o mover nada con schedule_video, pregúntame.\n\nEstado actual:\n${JSON.stringify(planSnapshot(), null, 2)}`,
          },
        },
      ],
    }),
  );

  for (const st of store.getWorkflow().stages) {
    const guide = { ...st.guide, agent: st.guide.agent || `Eres un agente guía de la fase «${st.label}». Ayuda al creador a cumplir su checklist.` };
    server.registerPrompt(
      `guia-${st.id}`,
      {
        title: `Agente guía: ${guide.title}`,
        description: guide.principle,
        argsSchema: { project_id: z.string().describe("id del vídeo en YTBoard") },
      },
      ({ project_id }) => {
        const p = store.getProject(project_id);
        const ctx = p ? describeProject(p) : `No se encontró el proyecto ${project_id}; usa list_projects.`;
        return {
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: `${guide.agent}\n\nPrincipio: ${guide.principle}\n\nPreguntas guía:\n${guide.questions.map((q) => `- ${q}`).join("\n")}\n\nChecklist de la fase:\n${guide.checklist.map((c) => `- ${c}`).join("\n")}\n\n${ctx}\n\nTrabaja paso a paso conmigo, una pregunta cada vez, y guarda el resultado en YTBoard con las herramientas.`,
              },
            },
          ],
        };
      },
    );
  }

  return server;
}
