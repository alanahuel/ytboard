// Planificación editorial y métricas. Funciones puras (sin servidor): las usan el
// calendario, las métricas, el tablero y el MCP con los mismos números.
//
// Idea central: el ritmo (p. ej. 1 vídeo/semana, viernes) define huecos de publicación;
// cada vídeo tiene tipo (ensayo con investigación o ligero) y, si se programa, fecha.
// Con el historial de fases (automático) se mide cuánto tarda cada fase y se planifica
// hacia atrás: «para salir el viernes, hoy debería estar en Grabación».

import type { Stage, Workflow } from "./workflow";

export type VideoKind = "ensayo" | "ligero";
export const KIND_LABEL: Record<VideoKind, string> = { ensayo: "Ensayo", ligero: "Ligero" };
export const KIND_HINT: Record<VideoKind, string> = {
  ensayo: "Largo, con investigación",
  ligero: "Corto, poca investigación",
};

export type Planning = {
  /** Vídeos a publicar por semana. */
  perWeek: number;
  /** Día de publicación: 1 = lunes … 7 = domingo. */
  weekday: number;
  /** Patrón que se repite hueco a hueco (p. ej. ensayo, ligero, ligero). */
  pattern: VideoKind[];
  /** Máximo de vídeos en curso a la vez por tipo (tu regla: 1 ensayo + 1 ligero). */
  wip: Record<VideoKind, number>;
  /** Vídeos terminados esperando a publicarse que quieres tener (la «recámara»). */
  bufferTarget: number;
};

export const DEFAULT_PLANNING: Planning = {
  perWeek: 1,
  weekday: 5,
  pattern: ["ensayo", "ligero"],
  wip: { ensayo: 1, ligero: 1 },
  bufferTarget: 2,
};

export const WEEKDAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

export type HistoryEntry = { stage: string; at: string };

/** Lo que la planificación necesita de cada vídeo. */
export type PlanVideo = {
  id: string;
  title: string;
  kind: VideoKind;
  format: "largo" | "short";
  stage: string;
  publishDate?: string;
  publishedAt?: string;
  createdAt: string;
  history: HistoryEntry[];
  /** Minutos de trabajo registrados en YTBoard por fase (aprox.). */
  activity: Record<string, number>;
  linked: boolean;
};

/* ── Fechas (días locales, sin horas) ───────────────────────────── */

const DAY = 86_400_000;
export function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function parseYmd(s: string) {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + Math.round(n));
export const today = () => {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
};
export const daysBetween = (a: Date, b: Date) => (b.getTime() - a.getTime()) / DAY;
/** Lunes de la semana de `d`. */
export function weekStart(d: Date) {
  const day = (d.getDay() + 6) % 7;
  return addDays(d, -day);
}
const EPOCH_MONDAY = new Date(1970, 0, 5);
const weekIndex = (monday: Date) => Math.round(daysBetween(EPOCH_MONDAY, monday) / 7);

export function fmtDay(d: Date) {
  return d.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
}
export function fmtDays(n: number) {
  if (!isFinite(n)) return "—";
  if (n < 1) return `${Math.max(1, Math.round(n * 24))} h`;
  return `${Math.round(n * 10) / 10} d`.replace(".", ",");
}

/* ── Papeles de las fases ───────────────────────────────────────── */

export type Role = "idea" | "work" | "published" | "after" | "discarded";

const keyOf = (s: Stage) => (s.origin?.split(":")[1] ?? s.id).replace(/^titulo-miniatura$/, "titulo");

/** Qué papel juega cada fase en el plan (deducido del flujo, sea cual sea su orden). */
export function roles(wf: Workflow): Record<string, Role> {
  const out: Record<string, Role> = {};
  const pubIdx = (() => {
    const i = wf.stages.findIndex((s) => keyOf(s) === "publicado");
    if (i >= 0) return i;
    for (let j = wf.stages.length - 1; j >= 0; j--) if (!["descartado", "retrospectiva"].includes(keyOf(wf.stages[j]))) return j;
    return wf.stages.length - 1;
  })();
  wf.stages.forEach((s, i) => {
    const k = keyOf(s);
    out[s.id] =
      k === "descartado" ? "discarded" : i === pubIdx ? "published" : i > pubIdx ? "after" : k === "idea" || (i === 0 && k !== "investigacion") ? "idea" : "work";
  });
  return out;
}

export const workStages = (wf: Workflow) => {
  const r = roles(wf);
  return wf.stages.filter((s) => r[s.id] === "work");
};

/* ── Estimaciones: por defecto, y aprendidas de tu historial ───── */

/** Días por fase para [ensayo, ligero] si aún no hay datos propios. */
const DEFAULT_DAYS: Record<string, [number, number]> = {
  investigacion: [7, 1],
  enfoque: [2, 0.5],
  titulo: [1, 0.5],
  narrativo: [4, 1],
  tecnico: [3, 1],
  visual: [2, 0.5],
  retencion: [1, 0.5],
  grabacion: [2, 1],
  edicion: [4, 2],
  revision: [1, 0.5],
};

export type StageDurations = Record<VideoKind, Record<string, number[]>>;

/** Días que ha pasado cada vídeo en cada fase (tramos ya cerrados). */
export function measuredDurations(videos: PlanVideo[]): StageDurations {
  const out: StageDurations = { ensayo: {}, ligero: {} };
  for (const v of videos) {
    const h = v.history;
    for (let i = 0; i < h.length - 1; i++) {
      const d = daysBetween(new Date(h[i].at), new Date(h[i + 1].at));
      if (d < 0) continue;
      (out[v.kind][h[i].stage] ??= []).push(d);
    }
  }
  return out;
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export type Estimate = { days: number; source: "medido" | "por defecto"; samples: number; fallback: number };

export function estimator(wf: Workflow, videos: PlanVideo[]) {
  const measured = measuredDurations(videos);
  const cache = new Map<string, Estimate>();
  return (kind: VideoKind, stageId: string): Estimate => {
    const key = `${kind}:${stageId}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const stage = wf.stages.find((s) => s.id === stageId);
    const def = stage ? DEFAULT_DAYS[keyOf(stage)] : undefined;
    const fallback = def ? def[kind === "ensayo" ? 0 : 1] : kind === "ensayo" ? 2 : 1;
    const xs = measured[kind][stageId] ?? [];
    const e: Estimate = xs.length >= 2 ? { days: avg(xs), source: "medido", samples: xs.length, fallback } : { days: fallback, source: "por defecto", samples: xs.length, fallback };
    cache.set(key, e);
    return e;
  };
}

/* ── Estado de cada vídeo ───────────────────────────────────────── */

export type Status = "publicado" | "a-tiempo" | "justo" | "en-riesgo" | "vencido" | "sin-fecha" | "descartado" | "idea";
export const STATUS_LABEL: Record<Status, string> = {
  publicado: "Publicado",
  "a-tiempo": "A tiempo",
  justo: "Va justo",
  "en-riesgo": "En riesgo",
  vencido: "Fecha pasada",
  "sin-fecha": "Sin fecha",
  descartado: "Descartado",
  idea: "Idea",
};

export type VideoPlan = {
  video: PlanVideo;
  role: Role;
  /** Días de trabajo que le quedan según las estimaciones. */
  remaining: number;
  eta: Date | null;
  /** Fase en la que debería estar hoy para llegar a su fecha. */
  expectedStage?: string;
  /** Día en que debería empezar a trabajarse (si aún no ha empezado). */
  startBy?: Date;
  slack?: number;
  status: Status;
  daysInStage: number;
};

export function planVideo(v: PlanVideo, wf: Workflow, est: ReturnType<typeof estimator>, now = today()): VideoPlan {
  const r = roles(wf);
  const role = r[v.stage] ?? "work";
  const work = workStages(wf);
  const lastEntry = [...v.history].reverse().find((h) => h.stage === v.stage);
  const daysInStage = lastEntry ? Math.max(0, daysBetween(new Date(lastEntry.at), new Date())) : 0;

  if (role === "published" || role === "after") return { video: v, role, remaining: 0, eta: null, status: "publicado", daysInStage };
  if (role === "discarded") return { video: v, role, remaining: 0, eta: null, status: "descartado", daysInStage };

  const idx = work.findIndex((s) => s.id === v.stage);
  const from = role === "idea" ? 0 : Math.max(0, idx);
  let remaining = 0;
  work.slice(from).forEach((s, i) => {
    const d = est(v.kind, s.id).days;
    remaining += i === 0 && role === "work" ? Math.max(d * 0.15, d - daysInStage) : d;
  });
  const eta = addDays(now, Math.ceil(remaining));

  if (!v.publishDate) return { video: v, role, remaining, eta, status: role === "idea" ? "idea" : "sin-fecha", daysInStage };

  const due = parseYmd(v.publishDate);
  // Hacia atrás desde la fecha: ventana de cada fase.
  let cursor = due;
  let expectedStage: string | undefined;
  let startBy = due;
  for (let i = work.length - 1; i >= 0; i--) {
    const start = addDays(cursor, -est(v.kind, work[i].id).days);
    if (!expectedStage && now >= start && now < cursor) expectedStage = work[i].id;
    cursor = start;
    startBy = start;
  }
  const slack = daysBetween(eta, due);
  const status: Status = due < now ? "vencido" : slack >= 2 ? "a-tiempo" : slack >= 0 ? "justo" : "en-riesgo";
  return { video: v, role, remaining, eta, expectedStage, startBy: now < startBy ? startBy : undefined, slack, status, daysInStage };
}

/* ── Calendario por semanas ─────────────────────────────────────── */

export type Slot = { date: Date; kind: VideoKind; video?: VideoPlan; suggestion?: VideoPlan };
export type Week = { monday: Date; slots: Slot[]; extra: VideoPlan[]; published: VideoPlan[]; past: boolean; current: boolean };

/** Día de publicación del hueco `j` de la semana (se reparten desde el día elegido). */
function slotDate(monday: Date, planning: Planning, j: number) {
  const step = planning.perWeek > 1 ? Math.max(1, Math.floor(7 / planning.perWeek)) : 7;
  return addDays(monday, (planning.weekday - 1 + j * step) % 7);
}

export function calendar(plans: VideoPlan[], planning: Planning, weeksBack = 2, weeksAhead = 10, now = today()): Week[] {
  const thisMonday = weekStart(now);
  const weeks: Week[] = [];
  const used = new Set<string>();
  const unscheduled = plans
    .filter((p) => !p.video.publishDate && (p.role === "work" || p.role === "idea"))
    .sort((a, b) => (a.eta?.getTime() ?? 0) - (b.eta?.getTime() ?? 0));

  for (let w = -weeksBack; w <= weeksAhead; w++) {
    const monday = addDays(thisMonday, w * 7);
    const sunday = addDays(monday, 6);
    const inWeek = (d?: string) => !!d && parseYmd(d) >= monday && parseYmd(d) <= sunday;
    const scheduled = plans
      .filter((p) => p.status !== "descartado" && inWeek(p.video.publishDate))
      .sort((a, b) => a.video.publishDate!.localeCompare(b.video.publishDate!));
    const published = plans.filter((p) => p.status === "publicado" && !p.video.publishDate && inWeek(p.video.publishedAt));
    const slots: Slot[] = Array.from({ length: planning.perWeek }, (_, j) => {
      const g = weekIndex(monday) * planning.perWeek + j;
      return { date: slotDate(monday, planning, j), kind: planning.pattern[((g % planning.pattern.length) + planning.pattern.length) % planning.pattern.length] ?? "ligero" };
    });
    // Coloca primero los vídeos del tipo del hueco (los publicados sin fecha cuentan para su semana).
    const pool = [...scheduled, ...published];
    for (const s of slots) {
      const i = pool.findIndex((p) => p.video.kind === s.kind);
      const pick = pool.splice(i >= 0 ? i : 0, pool.length ? 1 : 0)[0];
      if (pick) s.video = pick;
    }
    // Sugerencias para huecos futuros vacíos: lo que llegaría a tiempo, mejor si es del tipo.
    if (w >= 0) {
      for (const s of slots.filter((x) => !x.video)) {
        const fits = unscheduled.filter((p) => !used.has(p.video.id) && p.eta && p.eta <= s.date);
        const pick = fits.find((p) => p.video.kind === s.kind) ?? fits[0];
        if (pick) {
          s.suggestion = pick;
          used.add(pick.video.id);
        }
      }
    }
    weeks.push({ monday, slots, extra: pool.filter((p) => p.status !== "publicado"), published: pool.filter((p) => p.status === "publicado"), past: w < 0, current: w === 0 });
  }
  return weeks;
}

/* ── Métricas e ideas de mejora ─────────────────────────────────── */

export type Insight = { level: "bien" | "info" | "aviso" | "alerta"; title: string; detail: string };

export type Stats = {
  publishedCount: number;
  weekly: { monday: Date; count: number }[];
  weeksMet: number;
  weeksCounted: number;
  leadTime: Record<VideoKind, { avg: number; samples: number }>;
  stageAvg: Record<VideoKind, { stage: Stage; est: Estimate; share: number }[]>;
  inProgress: Record<VideoKind, number>;
  buffer: number;
  activeHours: Record<VideoKind, number>;
  insights: Insight[];
};

export function computeStats(videos: PlanVideo[], wf: Workflow, planning: Planning, now = today()): Stats {
  const est = estimator(wf, videos);
  const plans = videos.map((v) => planVideo(v, wf, est, now));
  const r = roles(wf);
  const work = workStages(wf);
  const kinds: VideoKind[] = ["ensayo", "ligero"];

  // Publicaciones por semana (12 semanas).
  const thisMonday = weekStart(now);
  const pubDates = videos.filter((v) => v.publishedAt).map((v) => new Date(v.publishedAt!));
  const weekly = Array.from({ length: 12 }, (_, i) => {
    const monday = addDays(thisMonday, (i - 11) * 7);
    const end = addDays(monday, 7);
    return { monday, count: pubDates.filter((d) => d >= monday && d < end).length };
  });
  const first = pubDates.length ? weekStart(new Date(Math.min(...pubDates.map((d) => d.getTime())))) : null;
  // Semanas cerradas desde la primera publicación (la actual no cuenta hasta que acabe).
  const closed = weekly.filter((w) => first && w.monday >= first && w.monday < thisMonday);
  const weeksMet = closed.filter((w) => w.count >= planning.perWeek).length;

  // Tiempo total de trabajo (de salir de la idea a publicar).
  const leadTime = Object.fromEntries(
    kinds.map((k) => {
      const xs = videos
        .filter((v) => v.kind === k && v.publishedAt)
        .map((v) => {
          const start = v.history.find((h) => r[h.stage] === "work");
          return start ? daysBetween(new Date(start.at), new Date(v.publishedAt!)) : NaN;
        })
        .filter((x) => isFinite(x) && x >= 0);
      return [k, { avg: xs.length ? avg(xs) : NaN, samples: xs.length }];
    }),
  ) as Stats["leadTime"];

  const stageAvg = Object.fromEntries(
    kinds.map((k) => {
      const rows = work.map((s) => ({ stage: s, est: est(k, s.id), share: 0 }));
      const total = rows.reduce((a, x) => a + x.est.days, 0) || 1;
      rows.forEach((x) => (x.share = x.est.days / total));
      return [k, rows];
    }),
  ) as Stats["stageAvg"];

  const active = plans.filter((p) => p.role === "work");
  const inProgress = { ensayo: active.filter((p) => p.video.kind === "ensayo").length, ligero: active.filter((p) => p.video.kind === "ligero").length };
  // Recámara: vídeos en la última fase de trabajo (terminados o casi), sin publicar.
  const lastWork = work.at(-1)?.id;
  const buffer = plans.filter((p) => p.video.stage === lastWork).length;
  const activeHours = Object.fromEntries(
    kinds.map((k) => [k, videos.filter((v) => v.kind === k).reduce((a, v) => a + Object.values(v.activity).reduce((x, y) => x + y, 0), 0) / 60]),
  ) as Stats["activeHours"];

  /* Ideas de mejora (reglas sencillas, explicables) */
  const insights: Insight[] = [];
  const weeksAhead = calendar(plans, planning, 0, 2, now);
  const next = weeksAhead.flatMap((w) => w.slots).filter((s) => s.date >= now)[0];
  if (next) {
    const when = fmtDay(next.date);
    if (next.video) {
      const p = next.video;
      if (p.status === "en-riesgo")
        insights.push({
          level: "alerta",
          title: `«${p.video.title}» no llega al ${when}`,
          detail: `Le quedan unos ${fmtDays(p.remaining)} de trabajo. Mueve la fecha, recorta alcance o adelanta un ligero que llegue.`,
        });
      else if (p.status === "justo") insights.push({ level: "aviso", title: `«${p.video.title}» va justo para el ${when}`, detail: "Cualquier imprevisto lo retrasa: protege las sesiones de trabajo de estos días." });
      else insights.push({ level: "bien", title: `El ${when} sale «${p.video.title}»`, detail: `Va a tiempo (margen de ${fmtDays(p.slack ?? 0)}).` });
    } else if (next.suggestion) {
      insights.push({
        level: "aviso",
        title: `El hueco del ${when} está vacío`,
        detail: `«${next.suggestion.video.title}» (${KIND_LABEL[next.suggestion.video.kind].toLowerCase()}) estaría listo hacia el ${fmtDay(next.suggestion.eta!)}: prográmalo.`,
      });
    } else {
      insights.push({
        level: "alerta",
        title: `Nada llega al ${when}`,
        detail: "Ningún vídeo en curso estaría listo. Si no se puede, no se puede: elige un ligero para la semana siguiente y empiézalo ya.",
      });
    }
  }

  if (closed.length >= 2) {
    const pct = Math.round((weeksMet / closed.length) * 100);
    insights.push({
      level: pct >= 75 ? "bien" : pct >= 50 ? "aviso" : "alerta",
      title: `Has cumplido ${weeksMet} de ${closed.length} semanas (${pct} %)`,
      detail: pct >= 75 ? "El ritmo se sostiene." : "Para recuperar el ritmo, alterna más ligeros entre ensayos y adelanta la recámara.",
    });
  }

  for (const k of kinds) {
    const rows = stageAvg[k].filter((x) => x.est.source === "medido");
    if (!rows.length) continue;
    const top = [...stageAvg[k]].sort((a, b) => b.est.days - a.est.days)[0];
    if (top.est.source === "medido" && top.share >= 0.35)
      insights.push({
        level: "info",
        title: `En los ${KIND_LABEL[k].toLowerCase()}s, «${top.stage.label}» se lleva el ${Math.round(top.share * 100)} % del tiempo`,
        detail: `Media de ${fmtDays(top.est.days)} (${top.est.samples} vídeos). ${
          /investig/i.test(top.stage.label) ? "Acota la pregunta y separa fuentes esenciales de opcionales: las opcionales no bloquean." : "Mira qué la frena: ¿falta una decisión, un recurso o una sesión fija en el calendario?"
        }`,
      });
    for (const x of rows) {
      if (x.est.days > x.est.fallback * 1.75 && x.est.fallback >= 0.5)
        insights.push({
          level: "info",
          title: `«${x.stage.label}» te lleva más de lo previsto en los ${KIND_LABEL[k].toLowerCase()}s`,
          detail: `${fmtDays(x.est.days)} de media frente a ${fmtDays(x.est.fallback)} estimados. El plan ya usa tu tiempo real.`,
        });
    }
  }

  for (const k of kinds)
    if (inProgress[k] > planning.wip[k])
      insights.push({
        level: "aviso",
        title: `${inProgress[k]} ${KIND_LABEL[k].toLowerCase()}s en curso (tu límite es ${planning.wip[k]})`,
        detail: "Abrir muchos a la vez alarga todos. Termina uno antes de empezar otro; el resto puede esperar en Idea.",
      });

  for (const p of active)
    if (p.daysInStage > 14)
      insights.push({
        level: "aviso",
        title: `«${p.video.title}» lleva ${Math.round(p.daysInStage)} días en ${wf.stages.find((s) => s.id === p.video.stage)?.label}`,
        detail: "¿Sigue vivo? Decide la siguiente acción concreta o devuélvelo a Idea (o a Descartado) sin culpa.",
      });

  if (buffer < planning.bufferTarget)
    insights.push({
      level: "info",
      title: `Recámara: ${buffer} de ${planning.bufferTarget} vídeos casi listos`,
      detail: "Una recámara te cubre las semanas malas. Grabar en lote dos ligeros seguidos es la forma más barata de llenarla.",
    });

  if (!pubDates.length)
    insights.push({
      level: "info",
      title: "Aún no hay vídeos publicados",
      detail: "Las estimaciones son por defecto. Cada cambio de fase se registra solo: al publicar los primeros, el plan aprenderá tus tiempos reales.",
    });

  return { publishedCount: pubDates.length, weekly, weeksMet, weeksCounted: closed.length, leadTime, stageAvg, inProgress, buffer, activeHours, insights };
}
