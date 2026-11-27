import type { SceneKind } from "./method";
import type { HistoryEntry, VideoKind } from "./planning";

export type Scene = {
  id: string;
  kind: SceneKind;
  /** Plano: va encima del diálogo. */
  shot: string;
  dialogue: string;
  /** Efecto / transición: va debajo de la escena. */
  effect: string;
  music: string;
  resources: string;
};

export type Script = {
  narrative: string;
  scenes: Scene[];
  hook: string;
  need: string;
  cta: string;
  brandMoments: string;
  montage: string;
};

export type BoardNode = {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
  width?: number;
  height?: number;
  style?: Record<string, unknown>;
  zIndex?: number;
  /** Marco que contiene el nodo; su posición es relativa al marco. */
  parentId?: string;
};

export type BoardEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
  type?: string;
  data?: Record<string, unknown>;
};

export type Board = { nodes: BoardNode[]; edges: BoardEdge[] };

export type Project = {
  id: string;
  title: string;
  format: "largo" | "short";
  /** Id de una fase del flujo (lib/workflow.ts). */
  stage: string;
  references: string[];
  script: Script;
  /** Ítems marcados de las checklists, clave `${stage}:${index}`. */
  checks: Record<string, boolean>;
  board: Board;
  /** Ensayo (con investigación) o ligero. */
  kind: VideoKind;
  /** Fecha de publicación planeada (YYYY-MM-DD). */
  publishDate?: string;
  /** Cuándo llegó a la fase de publicado (automático). */
  publishedAt?: string;
  /** Cada cambio de fase con su fecha (automático): de aquí salen las métricas. */
  history: HistoryEntry[];
  /** Minutos de trabajo en YTBoard por fase (automático, aproximado). */
  activity: Record<string, number>;
  lastActivityAt?: string;
  /** Notas de Obsidian asociadas (investigación). */
  notes: NoteRef[];
  todoist?: TodoistLink;
  /** @deprecated v0.1: proyecto creado por «Enviar a Todoist»; se migra a `todoist`. */
  todoistProjectId?: string;
  createdAt: string;
  updatedAt: string;
};

export type ProjectSummary = Pick<Project, "id" | "title" | "format" | "stage" | "updatedAt" | "kind" | "publishDate" | "publishedAt"> & {
  scenes: number;
  progress: number;
  /** Tiene tarjeta en el tablero de YouTube de Todoist. */
  linked: boolean;
  notes: number;
};

export type Idea = { id: string; text: string; createdAt: string };

export type NoteRef = { path: string; title: string };

/**
 * Enlace de un vídeo con Todoist, siguiendo el sistema del canal:
 * una tarjeta por vídeo en el tablero de YouTube (se mueve de sección con la fase) y
 * sus acciones como subtareas de la tarjeta o en un subproyecto propio (ensayos).
 */
export type TodoistLink = {
  cardId?: string;
  mode: "subtasks" | "subproject";
  subprojectId?: string;
  subprojectName?: string;
  /** Punto de checklist (`fase:índice`) → id de la tarea creada para él. */
  taskMap: Record<string, string>;
};

/** Configuración global de Todoist (el token va aparte, en secrets.json). */
export type TodoistConfig = {
  boardProjectId?: string;
  boardProjectName?: string;
  /** Fase de YTBoard → sección del tablero de YouTube en Todoist. */
  sectionMap: Record<string, string>;
};
