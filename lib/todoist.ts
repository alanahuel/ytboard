import "server-only";
import { getProject, getSecret, getTodoistConfig, getWorkflow, setSecret, updateProject } from "./db";
import type { Project, TodoistLink } from "./types";
import { stageIn } from "./workflow";

// Integración con la API v1 unificada de Todoist (https://developer.todoist.com/api/v1/).
// Sigue el sistema del canal: un tablero «YouTube» con una tarjeta por vídeo, que se
// mueve de sección según la fase, y las acciones como subtareas de la tarjeta o en un
// subproyecto (ensayos). Las notas viven en Obsidian; Todoist solo lleva acciones.

const API = "https://api.todoist.com/api/v1";

export type TdProject = { id: string; name: string; parent_id: string | null; color?: string; view_style?: string; inbox_project?: boolean };
export type TdSection = { id: string; name: string; project_id: string; section_order?: number };
export type TdTask = {
  id: string;
  content: string;
  description: string;
  checked: boolean;
  completed_at?: string | null;
  due: { date: string; string?: string; is_recurring?: boolean } | null;
  priority: number;
  project_id: string;
  section_id: string | null;
  parent_id: string | null;
  labels: string[];
  child_order?: number;
};

export class TodoistError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export function getToken() {
  return process.env.TODOIST_API_TOKEN || getSecret("todoist");
}
export const todoistConfigured = () => Boolean(getToken());
export function saveToken(token: string | null) {
  setSecret("todoist", token?.trim() || null);
}

async function call<T>(method: "GET" | "POST" | "DELETE", pathname: string, body?: unknown, query?: Record<string, string | undefined>): Promise<T> {
  const token = getToken();
  if (!token) throw new TodoistError("Conecta Todoist en Ajustes (falta el token)", 412);
  const url = new URL(`${API}${pathname}`);
  for (const [k, v] of Object.entries(query ?? {})) if (v) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (res.status === 401 || res.status === 403) throw new TodoistError("Todoist rechaza el token: revísalo en Ajustes", 401);
  if (res.status === 404) throw new TodoistError("No existe en Todoist", 404);
  if (!res.ok) throw new TodoistError(`Todoist ${method} ${pathname}: ${res.status} ${(await res.text()).slice(0, 200)}`, 502);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

/** Recorre la paginación por cursor (`results` + `next_cursor`). */
async function all<T>(pathname: string, query: Record<string, string | undefined> = {}): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 20; i++) {
    const page = await call<{ results: T[]; next_cursor: string | null }>("GET", pathname, undefined, { ...query, limit: "200", cursor });
    out.push(...page.results);
    if (!page.next_cursor) break;
    cursor = page.next_cursor;
  }
  return out;
}

/* ── Lectura ────────────────────────────────────────────────────── */

export const listProjects = () => all<TdProject>("/projects");
export const listSections = (projectId: string) => all<TdSection>("/sections", { project_id: projectId });
export const listTasks = (q: { project_id?: string; section_id?: string; parent_id?: string }) => all<TdTask>("/tasks", q);

export async function getTask(id: string): Promise<TdTask | null> {
  try {
    return await call<TdTask>("GET", `/tasks/${id}`);
  } catch (e) {
    if (e instanceof TodoistError && e.status === 404) return null;
    throw e;
  }
}

/** Tareas completadas en los últimos 90 días (máximo que permite la API). */
export async function completedTasks(q: { project_id?: string; parent_id?: string }): Promise<TdTask[]> {
  const until = new Date();
  const since = new Date(until.getTime() - 89 * 86400_000);
  const out: TdTask[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 5; i++) {
    const page = await call<{ items: TdTask[]; next_cursor?: string | null }>("GET", "/tasks/completed/by_completion_date", undefined, {
      ...q,
      since: since.toISOString(),
      until: until.toISOString(),
      limit: "200",
      cursor,
    });
    out.push(...(page.items ?? []));
    if (!page.next_cursor) break;
    cursor = page.next_cursor;
  }
  return out;
}

/** Proyectos que parecen del canal: el tablero editorial y sus subproyectos. */
export function suggestBoards(projects: TdProject[]) {
  const re = /youtube|v[ií]deo|canal|\byt\b/i;
  return projects.filter((p) => re.test(p.name) && !p.inbox_project);
}

/* ── Escritura ──────────────────────────────────────────────────── */

export const createTask = (body: {
  content: string;
  description?: string;
  project_id?: string;
  section_id?: string;
  parent_id?: string;
  due_string?: string;
  priority?: number;
  labels?: string[];
}) => call<TdTask>("POST", "/tasks", body);
export const closeTask = (id: string) => call<void>("POST", `/tasks/${id}/close`);
export const reopenTask = (id: string) => call<void>("POST", `/tasks/${id}/reopen`);
export const moveTask = (id: string, to: { section_id?: string; project_id?: string; parent_id?: string }) =>
  call<void>("POST", `/tasks/${id}/move`, to);
export const updateTask = (id: string, body: Record<string, unknown>) => call<TdTask>("POST", `/tasks/${id}`, body);
export const createProject = (body: { name: string; parent_id?: string; color?: string }) => call<TdProject>("POST", "/projects", body);
export const createSection = (body: { name: string; project_id: string }) => call<TdSection>("POST", "/sections", body);

/* ── Sincronización vídeo ↔ Todoist ─────────────────────────────── */

const appLink = (appUrl: string, p: Project) => `YTBoard: ${appUrl}/p/${p.id}`;

/** Fase de YTBoard → sección del tablero (si está configurada). */
function sectionForStage(stage: string) {
  return getTodoistConfig().sectionMap[stage];
}

/** Lleva la tarjeta del vídeo a la sección de su fase actual. Silencioso si no aplica. */
export async function pushStage(p: Project) {
  const section = sectionForStage(p.stage);
  if (!todoistConfigured() || !p.todoist?.cardId || !section) return false;
  await moveTask(p.todoist.cardId, { section_id: section });
  return true;
}

/**
 * La fecha de publicación es un compromiso real: va a la tarjeta como fecha límite
 * (deadline), sin convertirla en tarea con fecha que ensucie «Hoy».
 */
export async function pushPublishDate(p: Project) {
  if (!todoistConfigured() || !p.todoist?.cardId) return false;
  await updateTask(p.todoist.cardId, { deadline_date: p.publishDate ?? null });
  return true;
}

/** Marca o desmarca en Todoist las tareas creadas desde la checklist. */
export async function pushChecks(p: Project, before: Record<string, boolean>) {
  if (!todoistConfigured() || !p.todoist) return 0;
  let n = 0;
  for (const [key, taskId] of Object.entries(p.todoist.taskMap)) {
    const now = !!p.checks[key];
    if (now === !!before[key]) continue;
    try {
      await (now ? closeTask(taskId) : reopenTask(taskId));
      n++;
    } catch (e) {
      if (!(e instanceof TodoistError && e.status === 404)) throw e;
    }
  }
  return n;
}

/** Dónde viven las acciones del vídeo. */
function actionsQuery(link: TodoistLink) {
  if (link.mode === "subproject" && link.subprojectId) return { project_id: link.subprojectId };
  if (link.cardId) return { parent_id: link.cardId };
  return null;
}

async function sectionInSubproject(projectId: string, name: string) {
  const sections = await listSections(projectId);
  const hit = sections.find((s) => s.name.toLowerCase().includes(name.toLowerCase()));
  return hit ?? (await createSection({ name, project_id: projectId }));
}

/**
 * Crea en Todoist una tarea por cada punto de checklist sin marcar que aún no tenga
 * tarea (no duplica). En un subproyecto van a la sección de su fase.
 */
export async function pushChecklist(p: Project, appUrl: string) {
  const link = p.todoist;
  if (!link) throw new TodoistError("Vincula antes el vídeo con Todoist");
  const where = actionsQuery(link);
  if (!where) throw new TodoistError("El vídeo no tiene tarjeta ni subproyecto en Todoist");
  const wf = getWorkflow();
  const taskMap = { ...link.taskMap };
  let created = 0;
  for (const stage of wf.stages) {
    const pending = stage.guide.checklist.map((item, i) => ({ item, key: `${stage.id}:${i}` })).filter((x) => !p.checks[x.key] && !taskMap[x.key]);
    if (!pending.length) continue;
    const section = link.mode === "subproject" && link.subprojectId ? await sectionInSubproject(link.subprojectId, stage.label) : null;
    for (const { item, key } of pending) {
      const t = await createTask({
        content: item,
        description: `${stage.label} · ${appLink(appUrl, p)}`,
        ...(section ? { project_id: link.subprojectId, section_id: section.id } : { parent_id: link.cardId }),
        labels: ["ytboard"],
      });
      taskMap[key] = t.id;
      created++;
    }
  }
  updateProject(p.id, { todoist: { ...link, taskMap } });
  return created;
}

export type TodoistView = {
  configured: boolean;
  boardProjectId?: string;
  link?: TodoistLink;
  card?: TdTask | null;
  cardSection?: string;
  sections: TdSection[];
  active: TdTask[];
  completed: TdTask[];
  /** Cambios traídos de Todoist en esta sincronización. */
  pulled: { stage?: string; checked: string[]; unchecked: string[] };
};

/**
 * Lee el estado del vídeo en Todoist y trae los cambios hechos allí:
 * - tareas de checklist completadas o reabiertas → se marcan o desmarcan aquí;
 * - tarjeta movida de sección en el tablero → la fase del vídeo la sigue.
 */
export async function syncProject(id: string): Promise<TodoistView> {
  const p = getProject(id);
  if (!p) throw new TodoistError("No existe el vídeo", 404);
  const cfg = getTodoistConfig();
  const view: TodoistView = {
    configured: todoistConfigured(),
    boardProjectId: cfg.boardProjectId,
    link: p.todoist,
    sections: [],
    active: [],
    completed: [],
    pulled: { checked: [], unchecked: [] },
  };
  if (!view.configured || !p.todoist) return view;
  const link = p.todoist;
  const where = actionsQuery(link);

  const [card, active, completed, sections, boardSections] = await Promise.all([
    link.cardId ? getTask(link.cardId) : Promise.resolve(null),
    where ? listTasks(where) : Promise.resolve([]),
    where ? completedTasks(where).catch(() => []) : Promise.resolve([]),
    link.mode === "subproject" && link.subprojectId ? listSections(link.subprojectId) : Promise.resolve([]),
    cfg.boardProjectId ? listSections(cfg.boardProjectId).catch(() => []) : Promise.resolve([]),
  ]);
  view.card = card;
  view.active = active.sort((a, b) => (a.child_order ?? 0) - (b.child_order ?? 0));
  view.completed = completed;
  view.sections = sections;
  view.cardSection = boardSections.find((s) => s.id === card?.section_id)?.name;

  const activeIds = new Set(active.map((t) => t.id));
  const doneIds = new Set(completed.map((t) => t.id));
  const checks = { ...p.checks };
  const taskMap = { ...link.taskMap };
  for (const [key, taskId] of Object.entries(taskMap)) {
    if (activeIds.has(taskId)) {
      if (checks[key]) {
        checks[key] = false;
        view.pulled.unchecked.push(key);
      }
    } else if (doneIds.has(taskId)) {
      if (!checks[key]) {
        checks[key] = true;
        view.pulled.checked.push(key);
      }
    } else {
      // Borrada en Todoist: se suelta el vínculo, la checklist queda como estaba.
      delete taskMap[key];
    }
  }

  // La tarjeta se ha movido en el tablero: la fase sigue a la sección.
  let stage = p.stage;
  if (card?.section_id && cfg.sectionMap[p.stage] !== card.section_id) {
    const wf = getWorkflow();
    const match = wf.stages.find((s) => cfg.sectionMap[s.id] === card.section_id);
    if (match) {
      stage = match.id;
      view.pulled.stage = stageIn(wf, match.id).label;
    }
  }

  if (view.pulled.checked.length || view.pulled.unchecked.length || stage !== p.stage || Object.keys(taskMap).length !== Object.keys(link.taskMap).length) {
    updateProject(p.id, { checks, stage, todoist: { ...link, taskMap } });
    view.link = { ...link, taskMap };
  }
  return view;
}

/**
 * Tarjetas del tablero de YouTube con su sección, marcando cuáles ya están vinculadas
 * a un vídeo de YTBoard. Sirve para vincular e importar.
 */
export async function boardCards(linkedCardIds: Set<string>) {
  const cfg = getTodoistConfig();
  if (!cfg.boardProjectId) throw new TodoistError("Elige el tablero de YouTube en Ajustes");
  const [tasks, sections, projects] = await Promise.all([
    listTasks({ project_id: cfg.boardProjectId }),
    listSections(cfg.boardProjectId),
    listProjects(),
  ]);
  const subprojects = projects.filter((p) => p.parent_id === cfg.boardProjectId);
  return {
    sections,
    subprojects,
    cards: tasks
      .filter((t) => !t.parent_id)
      .map((t) => ({
        id: t.id,
        content: t.content,
        description: t.description,
        sectionId: t.section_id,
        sectionName: sections.find((s) => s.id === t.section_id)?.name,
        linked: linkedCardIds.has(t.id),
        subtasks: tasks.filter((x) => x.parent_id === t.id).length,
        // Ensayo grande: un subproyecto con un nombre parecido al de la tarjeta.
        subproject: subprojects.find((sp) => similar(sp.name, t.content)),
      })),
  };
}

function words(s: string) {
  return new Set(
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3),
  );
}

/** Coincidencia aproximada de títulos (dos o más palabras significativas en común). */
export function similar(a: string, b: string) {
  const wa = words(a);
  if (!wa.size) return false;
  let n = 0;
  for (const w of words(b)) if (wa.has(w)) n++;
  return n >= Math.min(2, wa.size);
}
