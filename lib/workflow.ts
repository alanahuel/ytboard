// Flujo de trabajo editable: las fases del tablero, cada una con su guía.
// Por defecto es el método de Belmont (lib/method.ts), pero se puede renombrar,
// recolorear, reordenar, ampliar con fases propias o con las plantillas sugeridas.
// Una fase nunca es solo una columna: siempre lleva principio, preguntas y checklist.

import { GUIDES, STAGES } from "./method";

export type StageGuide = {
  title: string;
  principle: string;
  questions: string[];
  checklist: string[];
  /** Instrucciones para el agente guía de la fase (prompt MCP). */
  agent: string;
};

export type Stage = {
  id: string;
  label: string;
  color: string;
  guide: StageGuide;
  /** De qué plantilla o fase del método viene (para «restaurar»). */
  origin?: string;
};

export type Workflow = { stages: Stage[] };

export const STAGE_COLORS = ["#8a7f72", "#c27c0e", "#3b6fb6", "#7c5cbf", "#d8344d", "#2f9466", "#2a8fa3", "#c8102e", "#b5527a", "#5f7a2e"];

export function defaultWorkflow(): Workflow {
  return {
    stages: STAGES.map((s) => {
      const g = GUIDES.find((x) => x.stage === s.id)!;
      return {
        id: s.id,
        label: s.label,
        color: s.color,
        origin: `method:${s.id}`,
        guide: { title: g.title, principle: g.principle, questions: [...g.questions], checklist: [...g.checklist], agent: g.agent },
      };
    }),
  };
}

/**
 * Fases sugeridas para flujos habituales de un canal (investigación, título y
 * miniatura, revisión…): añadirlas da una fase con guía, no una columna vacía.
 */
export const STAGE_TEMPLATES: (Omit<Stage, "id"> & { suggestedAfter?: string; hint: string })[] = [
  {
    label: "Investigación",
    color: "#2a8fa3",
    origin: "template:investigacion",
    suggestedAfter: "idea",
    hint: "Para guiones que necesitan fuentes antes de escribir.",
    guide: {
      title: "Investigación — fuentes antes que guion",
      principle:
        "Investiga con una pregunta, no a ciegas. Las notas y citas viven una sola vez en Obsidian y se asocian al vídeo; aquí solo van las acciones. Las fuentes complementarias no bloquean la publicación.",
      questions: [
        "¿Qué pregunta guía la investigación?",
        "¿Qué fuentes son esenciales y cuáles opcionales?",
        "¿Qué notas de Obsidian ya tienes sobre esto?",
        "¿Qué dato necesita verificación antes de decirlo en cámara?",
        "¿Alguna fuente sirve también para otros vídeos?",
      ],
      checklist: [
        "La pregunta de investigación está escrita",
        "Las fuentes esenciales están leídas",
        "Las notas útiles están asociadas en la pestaña Investigación",
        "Los datos clave están verificados",
      ],
      agent:
        "Eres un agente de investigación. Ayuda a acotar la pregunta del vídeo, busca en el vault de Obsidian del creador con search_notes, lee lo relevante con read_note y asocia lo útil con link_note. Distingue fuentes esenciales de opcionales y señala qué datos hay que verificar. No inventes citas: si algo no está en las notas, dilo.",
    },
  },
  {
    label: "Título y miniatura",
    color: "#b5527a",
    origin: "template:titulo-miniatura",
    suggestedAfter: "idea",
    hint: "Antes del guion, siempre: mata las malas ideas pronto.",
    guide: {
      title: "Título y miniatura — antes del guion",
      principle:
        "Si no eres capaz de escribir un título y bocetar una miniatura que tú mismo pincharías, el vídeo no se hace. Mata las malas ideas cuando cuestan 20 minutos, no 10 horas.",
      questions: [
        "¿Qué título pincharías tú?",
        "¿Qué se ve en la miniatura en un vistazo?",
        "¿La promesa del título se cumple en el vídeo?",
      ],
      checklist: [
        "Tengo un título que yo pincharía",
        "Hay un boceto de miniatura",
        "La promesa del título se cumple en la historia",
      ],
      agent:
        "Eres un agente de título y miniatura. Propón variantes de título a partir de la historia, critica su promesa y ayuda a describir una miniatura legible en pequeño. Si ninguna convence, dilo: la regla es no hacer el vídeo.",
    },
  },
  {
    label: "Enfoque",
    color: "#5f7a2e",
    origin: "template:enfoque",
    suggestedAfter: "idea",
    hint: "Para ensayos: qué pregunta responde y qué no es el vídeo.",
    guide: {
      title: "Enfoque y exploración",
      principle: "Un ensayo necesita una pregunta central y límites claros: qué es el vídeo y, sobre todo, qué no es.",
      questions: ["¿Cuál es la pregunta central?", "¿Qué NO es este vídeo?", "¿Desde qué experiencia personal lo cuentas?"],
      checklist: ["La pregunta central está escrita", "Los límites (qué no es) están claros"],
      agent: "Eres un agente de enfoque. Ayuda a formular la pregunta central del ensayo y a delimitar qué queda fuera.",
    },
  },
  {
    label: "Revisión final",
    color: "#7c5cbf",
    origin: "template:revision",
    suggestedAfter: "edicion",
    hint: "Lo que se revisa antes de subir.",
    guide: {
      title: "Revisión final antes de publicar",
      principle: "Último repaso con ojos de espectador: lo que falla aquí se ve para siempre.",
      questions: ["¿El hook funciona sin contexto?", "¿Hay algo que sobre en el primer minuto?"],
      checklist: [
        "Subtítulos en español e inglés",
        "Título, descripción y capítulos listos",
        "Miniatura final exportada",
        "Pantallas finales y tarjetas puestas",
      ],
      agent: "Eres un agente de revisión. Repasa la checklist de publicación y el guion de retención, y lista lo pendiente.",
    },
  },
  {
    label: "Aprendizaje y archivo",
    color: "#8a7f72",
    origin: "template:retrospectiva",
    hint: "Retrospectiva breve tras publicar.",
    guide: {
      title: "Aprendizaje y archivo",
      principle: "Completar la tarjeta tras publicar y hacer una breve retrospectiva: qué repetir y qué no.",
      questions: ["¿Qué funcionó y lo repetirías?", "¿Qué te costó más de lo previsto?", "¿Qué ideas nuevas han salido?"],
      checklist: ["Retrospectiva escrita", "Ideas nuevas apuntadas en la bandeja"],
      agent: "Eres un agente de retrospectiva. Ayuda a extraer tres aprendizajes concretos y apunta las ideas nuevas con add_idea.",
    },
  },
  {
    label: "Descartado",
    color: "#a39a8d",
    origin: "template:descartado",
    hint: "Descartar también es decidir.",
    guide: {
      title: "Descartado",
      principle: "Descartar también es decidir. Apunta por qué, por si algún día vuelve.",
      questions: ["¿Por qué se descarta?", "¿Hay algo aprovechable para otro vídeo?"],
      checklist: ["El motivo está apuntado"],
      agent: "Eres un agente de cierre. Ayuda a dejar escrito por qué se descarta y qué se puede reutilizar.",
    },
  },
];

export function slugify(label: string) {
  return (
    label
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "fase"
  );
}

export function uniqueStageId(label: string, taken: string[]) {
  const base = slugify(label);
  let id = base;
  for (let i = 2; taken.includes(id); i++) id = `${base}-${i}`;
  return id;
}

export function stageIn(wf: Workflow, id: string) {
  return wf.stages.find((s) => s.id === id) ?? wf.stages[0];
}

/** Valida y normaliza un flujo recibido del cliente o de un agente. */
export function sanitizeWorkflow(input: unknown): Workflow {
  const raw = (input as Workflow)?.stages;
  if (!Array.isArray(raw) || !raw.length) throw new Error("El flujo necesita al menos una fase");
  const seen = new Set<string>();
  const lines = (v: unknown) =>
    Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, 30) : [];
  const stages = raw.slice(0, 20).map((s) => {
    const label = String(s.label ?? "").trim().slice(0, 40) || "Fase";
    let id = String(s.id ?? "").trim() || slugify(label);
    if (!/^[a-z0-9-_]{1,48}$/.test(id) || seen.has(id)) id = uniqueStageId(label, [...seen]);
    seen.add(id);
    const g = (s.guide ?? {}) as Partial<StageGuide>;
    return {
      id,
      label,
      color: /^#[0-9a-f]{6}$/i.test(String(s.color)) ? String(s.color) : STAGE_COLORS[0],
      origin: s.origin ? String(s.origin).slice(0, 60) : undefined,
      guide: {
        title: String(g.title ?? label).slice(0, 120) || label,
        principle: String(g.principle ?? "").slice(0, 1200),
        questions: lines(g.questions),
        checklist: lines(g.checklist),
        agent: String(g.agent ?? "").slice(0, 2000),
      },
    };
  });
  return { stages };
}

export function progressOf(wf: Workflow, checks: Record<string, boolean>) {
  let total = 0;
  let done = 0;
  for (const s of wf.stages) {
    s.guide.checklist.forEach((_, i) => {
      total++;
      if (checks[`${s.id}:${i}`]) done++;
    });
  }
  return total ? Math.round((done / total) * 100) : 0;
}

/**
 * Mueve la fase `id` al hueco `slot` (0 = antes de la primera, n = después de la última),
 * contado sobre la lista original. Lo usan los arrastres de Ajustes y del tablero.
 */
export function moveStageTo<T extends { id: string }>(stages: T[], id: string, slot: number): T[] {
  const from = stages.findIndex((s) => s.id === id);
  if (from < 0) return stages;
  const to = slot > from ? slot - 1 : slot;
  if (to === from) return stages;
  const next = [...stages];
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item);
  return next;
}
