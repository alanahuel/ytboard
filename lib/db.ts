import "server-only";
import { DatabaseSync } from "node:sqlite";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { GUIDES, STAGES } from "./method";
import type { Board, Idea, NoteRef, Project, ProjectSummary, Scene, Script, TodoistConfig, TodoistLink } from "./types";
import { defaultWorkflow, progressOf, sanitizeWorkflow, type Workflow } from "./workflow";
import { DEFAULT_PLANNING, roles, type Planning, type PlanVideo, type VideoKind } from "./planning";

export const DATA_DIR = process.env.YTBOARD_DATA_DIR ?? path.join(process.cwd(), "data");

const globalForDb = globalThis as unknown as { __ytboardDb?: DatabaseSync; __ytboardSchema?: number };

/** Sube este número al añadir tablas: se aplica también a conexiones ya abiertas (recarga en caliente). */
const SCHEMA = 2;

function db() {
  if (!globalForDb.__ytboardDb) {
    mkdirSync(DATA_DIR, { recursive: true });
    const conn = new DatabaseSync(path.join(DATA_DIR, "ytboard.db"));
    conn.exec("PRAGMA journal_mode = WAL;");
    globalForDb.__ytboardDb = conn;
  }
  if (globalForDb.__ytboardSchema !== SCHEMA) {
    globalForDb.__ytboardDb.exec(`
      CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS ideas (id TEXT PRIMARY KEY, text TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
    globalForDb.__ytboardSchema = SCHEMA;
  }
  return globalForDb.__ytboardDb;
}

const now = () => new Date().toISOString();
export const newId = () => crypto.randomUUID().slice(0, 8);

export function emptyScript(narrative = ""): Script {
  return { narrative, scenes: [], hook: "", need: "", cta: "", brandMoments: "", montage: "" };
}

const FRAME_W = 520;
const FRAME_H = 640;
const GAP = 80;

/** Lienzo inicial: un marco por fase del método con sus preguntas guía como notas. */
export function templateBoard(): Board {
  const phases = GUIDES.filter((g) =>
    ["narrativo", "tecnico", "visual", "retencion"].includes(g.stage),
  );
  const nodes: Board["nodes"] = [];
  phases.forEach((g, i) => {
    const frameId = `frame-${g.stage}`;
    const stage = STAGES.find((s) => s.id === g.stage)!;
    nodes.push({
      id: frameId,
      type: "frame",
      position: { x: i * (FRAME_W + GAP), y: 0 },
      width: FRAME_W,
      height: FRAME_H,
      zIndex: -1,
      data: { title: `${i + 1}. ${g.title}`, color: stage.color, subtitle: g.principle },
    });
    g.questions.slice(0, 4).forEach((q, j) => {
      nodes.push({
        id: `q-${g.stage}-${j}`,
        type: "sticky",
        parentId: frameId,
        position: { x: 24 + (j % 2) * 244, y: 150 + Math.floor(j / 2) * 230 },
        width: 220,
        height: 200,
        data: { text: q, color: "yellow" },
      });
    });
  });
  return { nodes, edges: [] };
}

/* ── Ajustes y secretos ─────────────────────────────────────────── */

export function getSetting<T>(key: string, fallback: T): T {
  const row = db().prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as T) : fallback;
}

export function setSetting(key: string, value: unknown) {
  db()
    .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, JSON.stringify(value));
}

const SECRETS = () => path.join(DATA_DIR, "secrets.json");

/** Secretos (token de Todoist) fuera de la base de datos, en un archivo solo legible por el usuario. */
export function getSecret(key: string): string | undefined {
  try {
    return (JSON.parse(readFileSync(SECRETS(), "utf8")) as Record<string, string>)[key] || undefined;
  } catch {
    return undefined;
  }
}

export function setSecret(key: string, value: string | null) {
  mkdirSync(DATA_DIR, { recursive: true });
  let all: Record<string, string> = {};
  if (existsSync(SECRETS())) {
    try {
      all = JSON.parse(readFileSync(SECRETS(), "utf8"));
    } catch {}
  }
  if (value) all[key] = value;
  else delete all[key];
  writeFileSync(SECRETS(), JSON.stringify(all), { mode: 0o600 });
  chmodSync(SECRETS(), 0o600);
}

/* ── Flujo de trabajo ───────────────────────────────────────────── */

export function getWorkflow(): Workflow {
  return getSetting<Workflow | null>("workflow", null) ?? defaultWorkflow();
}

/**
 * Guarda el flujo. Los vídeos de fases eliminadas pasan a `moveTo` (o a la primera fase),
 * y la correspondencia con Todoist se limpia de fases que ya no existen.
 */
export function saveWorkflow(input: unknown, moveTo?: Record<string, string>): Workflow {
  const wf = sanitizeWorkflow(input);
  const ids = new Set(wf.stages.map((s) => s.id));
  for (const p of allProjects()) {
    if (!ids.has(p.stage)) {
      const target = moveTo?.[p.stage];
      p.stage = target && ids.has(target) ? target : wf.stages[0].id;
      save(p);
    }
  }
  const cfg = getTodoistConfig();
  cfg.sectionMap = Object.fromEntries(Object.entries(cfg.sectionMap).filter(([k]) => ids.has(k)));
  setSetting("todoist", cfg);
  setSetting("workflow", wf);
  return wf;
}

export function getTodoistConfig(): TodoistConfig {
  return { sectionMap: {}, ...getSetting<Partial<TodoistConfig>>("todoist", {}) };
}

/* ── Proyectos ──────────────────────────────────────────────────── */

/** Rellena campos nuevos en proyectos guardados con versiones anteriores. */
function normalize(p: Project): Project {
  p.notes ??= [];
  p.checks ??= {};
  p.kind ??= p.format === "short" ? "ligero" : "ensayo";
  p.history ??= [{ stage: p.stage, at: p.createdAt }];
  p.activity ??= {};
  if (!p.todoist && p.todoistProjectId) {
    p.todoist = { mode: "subproject", subprojectId: p.todoistProjectId, taskMap: {} };
  }
  if (p.todoist) p.todoist.taskMap ??= {};
  return p;
}

export function getPlanning(): Planning {
  const saved = getSetting<Partial<Planning>>("planning", {});
  return { ...DEFAULT_PLANNING, ...saved, wip: { ...DEFAULT_PLANNING.wip, ...saved.wip } };
}

export function savePlanning(input: Partial<Planning>): Planning {
  const cur = getPlanning();
  const n = (v: unknown, lo: number, hi: number, d: number) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : d);
  const kinds = (xs: unknown) => (Array.isArray(xs) ? xs.filter((x): x is VideoKind => x === "ensayo" || x === "ligero").slice(0, 12) : null);
  const next: Planning = {
    perWeek: n(input.perWeek ?? cur.perWeek, 1, 7, cur.perWeek),
    weekday: n(input.weekday ?? cur.weekday, 1, 7, cur.weekday),
    pattern: kinds(input.pattern)?.length ? kinds(input.pattern)! : cur.pattern,
    wip: {
      ensayo: n(input.wip?.ensayo ?? cur.wip.ensayo, 0, 9, cur.wip.ensayo),
      ligero: n(input.wip?.ligero ?? cur.wip.ligero, 0, 9, cur.wip.ligero),
    },
    bufferTarget: n(input.bufferTarget ?? cur.bufferTarget, 0, 12, cur.bufferTarget),
  };
  setSetting("planning", next);
  return next;
}

/** Lo que necesita la planificación de todos los vídeos. */
export function planVideos(): PlanVideo[] {
  return allProjects().map((p) => ({
    id: p.id,
    title: p.title,
    kind: p.kind,
    format: p.format,
    stage: p.stage,
    publishDate: p.publishDate,
    publishedAt: p.publishedAt,
    createdAt: p.createdAt,
    history: p.history,
    activity: p.activity,
    linked: !!p.todoist?.cardId,
  }));
}

export function linkedCardIds() {
  return new Set(allProjects().map((p) => p.todoist?.cardId).filter((x): x is string => !!x));
}

function allProjects(): Project[] {
  return (db().prepare("SELECT data FROM projects").all() as { data: string }[]).map((r) => normalize(JSON.parse(r.data)));
}

export function listProjects(): ProjectSummary[] {
  const wf = getWorkflow();
  const rows = db().prepare("SELECT data FROM projects ORDER BY updated_at DESC").all() as {
    data: string;
  }[];
  return rows.map((r) => {
    const p = normalize(JSON.parse(r.data) as Project);
    return {
      id: p.id,
      title: p.title,
      format: p.format,
      stage: p.stage,
      kind: p.kind,
      publishDate: p.publishDate,
      publishedAt: p.publishedAt,
      updatedAt: p.updatedAt,
      scenes: p.script.scenes.length,
      progress: progressOf(wf, p.checks),
      linked: !!p.todoist?.cardId,
      notes: p.notes.length,
    };
  });
}

export function getProject(id: string): Project | null {
  const row = db().prepare("SELECT data FROM projects WHERE id = ?").get(id) as
    | { data: string }
    | undefined;
  return row ? normalize(JSON.parse(row.data) as Project) : null;
}

function save(p: Project, fresh = false) {
  p.updatedAt = now();
  if (fresh) p.history = [{ stage: p.stage, at: p.updatedAt }];
  db()
    .prepare(
      "INSERT INTO projects (id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
    )
    .run(p.id, JSON.stringify(p), p.updatedAt);
  return p;
}

export function createProject(input: {
  title: string;
  format?: Project["format"];
  narrative?: string;
  stage?: string;
  kind?: VideoKind;
  todoist?: TodoistLink;
}): Project {
  const t = now();
  const wf = getWorkflow();
  const fallback = input.narrative ? (wf.stages.find((s) => s.id === "narrativo") ?? wf.stages[0]) : wf.stages[0];
  return save({
    id: newId(),
    title: input.title.trim() || "Vídeo sin título",
    format: input.format ?? "largo",
    stage: input.stage && wf.stages.some((s) => s.id === input.stage) ? input.stage : fallback.id,
    kind: input.kind === "ligero" || input.kind === "ensayo" ? input.kind : input.format === "short" ? "ligero" : "ensayo",
    history: [],
    activity: {},
    references: [],
    script: emptyScript(input.narrative ?? ""),
    checks: {},
    notes: [],
    todoist: input.todoist,
    board: templateBoard(),
    createdAt: t,
    updatedAt: t,
  } as Project, true);
}

export type ProjectPatch = Partial<
  Pick<Project, "title" | "format" | "stage" | "references" | "checks" | "board" | "notes" | "todoist" | "kind">
> & { script?: Partial<Script>; publishDate?: string | null };

/** Minutos entre ediciones que aún cuentan como la misma sesión de trabajo. */
const SESSION_GAP = 10;

export function updateProject(id: string, patch: ProjectPatch): Project | null {
  const p = getProject(id);
  if (!p) return null;
  const { script, stage, notes, kind, publishDate, ...rest } = patch;
  Object.assign(p, rest);
  if (script) p.script = { ...p.script, ...script };
  if (notes) p.notes = sanitizeNotes(notes);
  if (kind === "ensayo" || kind === "ligero") p.kind = kind;
  if (publishDate !== undefined) p.publishDate = publishDate && /^\d{4}-\d{2}-\d{2}$/.test(publishDate) ? publishDate : undefined;

  // Tiempo de trabajo: ediciones seguidas (menos de 10 min entre sí) suman a la fase actual.
  const t = new Date();
  if (p.lastActivityAt) {
    const gap = (t.getTime() - new Date(p.lastActivityAt).getTime()) / 60_000;
    if (gap > 0 && gap <= SESSION_GAP) p.activity[p.stage] = Math.round(((p.activity[p.stage] ?? 0) + gap) * 10) / 10;
  }
  p.lastActivityAt = t.toISOString();

  // Cambio de fase: queda en el historial y, al llegar a «publicado», se fecha solo.
  const wf = getWorkflow();
  if (stage !== undefined && stage !== p.stage && wf.stages.some((s) => s.id === stage)) {
    p.stage = stage;
    p.history.push({ stage, at: t.toISOString() });
    const role = roles(wf)[stage];
    if (role === "published" || role === "after") p.publishedAt ??= t.toISOString();
    else p.publishedAt = undefined;
  }
  return save(p);
}

function sanitizeNotes(notes: NoteRef[]): NoteRef[] {
  const seen = new Set<string>();
  return notes
    .filter((n) => typeof n?.path === "string" && n.path.endsWith(".md") && !n.path.includes("..") && !seen.has(n.path) && seen.add(n.path))
    .slice(0, 200)
    .map((n) => ({ path: n.path, title: String(n.title ?? n.path).slice(0, 200) }));
}

/** Asocia una nota de Obsidian a un vídeo (sin duplicar). */
export function linkNote(id: string, note: NoteRef) {
  const p = getProject(id);
  if (!p) return null;
  p.notes = sanitizeNotes([...p.notes, note]);
  return save(p);
}

export function addScene(id: string, scene: Omit<Scene, "id">, index?: number): Project | null {
  const p = getProject(id);
  if (!p) return null;
  const s: Scene = { id: newId(), ...scene };
  const at = index === undefined ? p.script.scenes.length : Math.max(0, Math.min(index, p.script.scenes.length));
  p.script.scenes.splice(at, 0, s);
  return save(p);
}

export function updateScene(id: string, sceneId: string, patch: Partial<Omit<Scene, "id">>) {
  const p = getProject(id);
  const s = p?.script.scenes.find((x) => x.id === sceneId);
  if (!p || !s) return null;
  Object.assign(s, patch);
  return save(p);
}

export function deleteScene(id: string, sceneId: string) {
  const p = getProject(id);
  if (!p) return null;
  p.script.scenes = p.script.scenes.filter((s) => s.id !== sceneId);
  return save(p);
}

export function addBoardNote(id: string, text: string, color = "yellow", frameStage?: string) {
  const p = getProject(id);
  if (!p) return null;
  const frame = frameStage ? p.board.nodes.find((n) => n.id === `frame-${frameStage}`) : undefined;
  const node: Board["nodes"][number] = { id: newId(), type: "sticky", position: { x: 0, y: 0 }, width: 220, height: 200, data: { text, color } };
  if (frame) {
    // Dentro del marco: posición relativa, en la siguiente casilla libre de la rejilla.
    const k = p.board.nodes.filter((n) => n.parentId === frame.id).length;
    node.parentId = frame.id;
    node.position = { x: 24 + (k % 2) * 244, y: 150 + Math.floor(k / 2) * 230 };
  } else {
    const k = p.board.nodes.filter((n) => !n.parentId && n.position.y > FRAME_H).length;
    node.position = { x: (k % 8) * 240, y: FRAME_H + GAP + Math.floor(k / 8) * 230 };
  }
  p.board.nodes.push(node);
  return save(p);
}

export function deleteProject(id: string) {
  db().prepare("DELETE FROM projects WHERE id = ?").run(id);
}

export function listIdeas(): Idea[] {
  return (
    db().prepare("SELECT id, text, created_at FROM ideas ORDER BY created_at DESC").all() as {
      id: string;
      text: string;
      created_at: string;
    }[]
  ).map((r) => ({ id: r.id, text: r.text, createdAt: r.created_at }));
}

export function addIdea(text: string): Idea {
  const idea = { id: newId(), text: text.trim(), createdAt: now() };
  db().prepare("INSERT INTO ideas (id, text, created_at) VALUES (?, ?, ?)").run(idea.id, idea.text, idea.createdAt);
  return idea;
}

export function deleteIdea(id: string) {
  db().prepare("DELETE FROM ideas WHERE id = ?").run(id);
}

/** Convierte una idea de la bandeja en un proyecto de vídeo. */
export function promoteIdea(id: string): Project | null {
  const row = db().prepare("SELECT text FROM ideas WHERE id = ?").get(id) as { text: string } | undefined;
  if (!row) return null;
  const title = row.text.split("\n")[0].slice(0, 80);
  const p = createProject({ title, narrative: row.text });
  deleteIdea(id);
  return p;
}
