// Método de guionización basado en «Aprende a contar Historias | Cómo hacer Guiones»
// (Christian Belmont, https://www.youtube.com/watch?v=O6LgWnITTEg).
// Todo lo que la app guía, el MCP y las tareas de Todoist sale de aquí.

export const STAGES = [
  { id: "idea", label: "Idea", color: "#8a7f72" },
  { id: "narrativo", label: "Guion narrativo", color: "#c27c0e" },
  { id: "tecnico", label: "Guion técnico", color: "#3b6fb6" },
  { id: "visual", label: "Imaginario visual", color: "#7c5cbf" },
  { id: "retencion", label: "Factores de retención", color: "#d8344d" },
  { id: "grabacion", label: "Grabación", color: "#2f9466" },
  { id: "edicion", label: "Edición", color: "#2a8fa3" },
  { id: "publicado", label: "Publicado", color: "#c8102e" },
] as const;

export type StageId = (typeof STAGES)[number]["id"];
export const STAGE_IDS = STAGES.map((s) => s.id) as [StageId, ...StageId[]];

export function stageOf(id: string) {
  return STAGES.find((s) => s.id === id) ?? STAGES[0];
}

// Código de colores del guion técnico tal y como lo usa Belmont. El «blanco» de los
// detalles se pinta en gris cálido para que se vea sobre el papel crema.
export const SCENE_KINDS = [
  { id: "camara", label: "Diálogo a cámara", color: "#3b6fb6" },
  { id: "otros", label: "Diálogo de otras personas", color: "#d8344d" },
  { id: "voz_off", label: "Voz en off", color: "#d4a017" },
  { id: "detalle", label: "Detalle / tipo de plano", color: "#a39a8d" },
] as const;

export type SceneKind = (typeof SCENE_KINDS)[number]["id"];
export const SCENE_KIND_IDS = SCENE_KINDS.map((k) => k.id) as [SceneKind, ...SceneKind[]];

export type Guide = {
  stage: StageId;
  title: string;
  principle: string;
  questions: string[];
  checklist: string[];
  /** Instrucciones para un agente (Claude vía MCP) que guía esta fase. */
  agent: string;
};

export const GUIDES: Guide[] = [
  {
    stage: "idea",
    title: "Captura de ideas",
    principle:
      "Las ideas salen de vivir experiencias: di que sí «por la anécdota» y apúntalo todo en el bloc de notas en cuanto aparece.",
    questions: [
      "¿Qué has vivido, aprendido o sentido últimamente que merezca contarse?",
      "¿Qué anécdota cuentas siempre en persona?",
      "¿Qué debería sentir alguien al terminar de verlo?",
    ],
    checklist: [
      "La idea está apuntada en la bandeja de ideas",
      "Sé qué emoción o aprendizaje deja el vídeo",
    ],
    agent:
      "Eres un agente que ayuda a encontrar ideas. Pregunta por experiencias recientes, anécdotas y aprendizajes del creador. No propongas temas genéricos: tira de lo que ha vivido. Guarda cada idea prometedora con la herramienta add_idea.",
  },
  {
    stage: "narrativo",
    title: "Guion narrativo — la historia",
    principle:
      "Primero la historia, luego la técnica. Escribe la historia tal y como te viene, sin pensar en cómo se editará. Un buen vídeo genera algo al terminar: la información sin emoción no se comparte.",
    questions: [
      "Si se lo contaras a un amigo en un bar, ¿cómo empezarías?",
      "¿Cuál es el conflicto o la tensión de la historia?",
      "¿Qué cambia entre el principio y el final?",
      "¿Qué emoción queda al acabar: aprender, compartir, comentar, reír, llorar…?",
    ],
    checklist: [
      "La historia completa está escrita de principio a fin",
      "Está escrita sin pensar en edición ni grabación",
      "Sé qué emoción genera al terminar",
    ],
    agent:
      "Eres un agente de guion narrativo. Entrevista al creador para que cuente la historia completa con sus palabras; no hables todavía de planos, efectos ni edición. Señala si el relato es solo información sin emoción. Cuando la historia esté clara, guárdala con update_script (campo narrative) respetando su voz.",
  },
  {
    stage: "tecnico",
    title: "Guion técnico — la edición se hace antes de grabar",
    principle:
      "Decide antes de grabar qué efectos, transiciones, música y recursos habrá en cada momento. Encima de cada diálogo, el plano; debajo, el efecto. Deja hueco al grabar para el lettering y los efectos.",
    questions: [
      "¿Qué plano imaginas encima de cada diálogo? (p. ej. «general contrapicado, tumbado en el sofá»)",
      "¿Qué efecto o transición va debajo de cada escena?",
      "¿Dónde entra y sale la música?",
      "¿Qué recursos (b-roll, objetos, localizaciones) necesitas grabar?",
      "¿Dónde vas a necesitar espacio libre en el encuadre para lettering?",
    ],
    checklist: [
      "Cada escena tiene plano, diálogo y efecto",
      "Las escenas están separadas por color (cámara, otros, voz en off, detalle)",
      "La lista de recursos a grabar está completa",
      "Sé qué pasa en cada segundo antes de encender la cámara",
    ],
    agent:
      "Eres un agente de guion técnico. Convierte el guion narrativo en escenas con add_scene: plano encima del diálogo, efecto debajo, música y recursos necesarios. Usa los tipos camara (azul), otros (rojo), voz_off (amarillo) y detalle (blanco). Pregunta cuando falte una decisión en lugar de inventarla.",
  },
  {
    stage: "visual",
    title: "Imaginario visual — ¿cómo me imagino que se vea?",
    principle:
      "Storyboard dibujado, generado con IA o un vídeo cutre con el móvil: no tiene que ser perfecto, solo que al grabar sepas qué hacer. Las partes a cámara se pueden improvisar; las voces en off, no.",
    questions: [
      "¿Qué referencias visuales (vídeos, frames, fotos) describen el look?",
      "¿Qué planos necesitan una prueba rápida con el móvil?",
      "¿Qué partes improvisarás y cuáles están cerradas?",
    ],
    checklist: [
      "Hay referencias o storyboard en el lienzo para las escenas clave",
      "Las voces en off están pensadas y cerradas",
      "Sé qué partes improviso a cámara",
    ],
    agent:
      "Eres un agente de imaginario visual. Para cada escena del guion técnico, ayuda a describir cómo se ve: composición, luz, movimiento, referencias. Añade notas de referencia al lienzo con add_board_note. Sugiere qué planos merecen una prueba con el móvil.",
  },
  {
    stage: "retencion",
    title: "Factores de retención — hook, necesidad y CTA",
    principle:
      "Antes de grabar, pregúntate qué puede funcionar y qué no. El hook abre una pregunta que solo se resuelve viendo el vídeo entero. Y deja un momento de marca personal: algo que técnicamente sobra pero hace que la gente sienta que te conoce.",
    questions: [
      "Hook: ¿qué pregunta abren los primeros segundos que solo se responde al final?",
      "Necesidad: ¿por qué alguien necesita ver esto ahora? ¿Qué problema resuelve o qué curiosidad genera?",
      "CTA: ¿qué quieres que haga al terminar (comentar, compartir, otro vídeo, suscribirse)? ¿Al final o en medio?",
      "Marca personal: ¿qué momento tuyo (guiño, objeto, referencia a otro vídeo) conecta este vídeo con tu universo?",
      "¿Es un vídeo para ser viral o para tu comunidad? Ambos valen.",
    ],
    checklist: [
      "El hook genera una pregunta que se resuelve al final",
      "La necesidad está clara",
      "El CTA está definido y colocado",
      "Hay al menos un momento de marca personal",
      "He ajustado la estructura para cumplir hook, necesidad y CTA",
    ],
    agent:
      "Eres un agente de retención. Revisa el guion con ojo crítico: ¿el hook abre una pregunta que solo se cierra al final? ¿Está clara la necesidad? ¿Hay CTA? ¿Hay un momento de marca personal? Da feedback concreto por escena y guarda hook, necesidad y CTA con update_script. Recuerda que no todo vídeo tiene que ser viral.",
  },
  {
    stage: "grabacion",
    title: "Grabación (y guion de montaje si hace falta)",
    principle:
      "Con el guion cerrado, la grabación se disfruta: la creatividad ya se volcó en el guion. El guion de montaje ordena el rodaje por días y momentos; solo merece la pena en producciones grandes.",
    questions: [
      "¿Hace falta guion de montaje (varias localizaciones, días o personas)?",
      "¿Qué escenas se pueden grabar juntas aunque no sean consecutivas?",
    ],
    checklist: [
      "Todos los recursos de la lista están grabados",
      "Los planos con lettering tienen espacio libre",
      "Las voces en off están grabadas",
    ],
    agent:
      "Eres un agente de producción. Si el rodaje es complejo, agrupa las escenas por localización y día (guion de montaje) y propón un orden de grabación. Crea las tareas de rodaje necesarias.",
  },
  {
    stage: "edicion",
    title: "Edición",
    principle:
      "Si el guion técnico está bien hecho, editar es ejecutar lo ya decidido: no improvises «a ver qué le meto».",
    questions: ["¿Qué del guion técnico no se ha podido ejecutar y por qué?"],
    checklist: [
      "Todos los efectos del guion técnico están aplicados",
      "El hook funciona en los primeros segundos",
      "El CTA está en el montaje",
    ],
    agent:
      "Eres un agente de edición. Compara el montaje con el guion técnico escena a escena y lista lo pendiente.",
  },
  {
    stage: "publicado",
    title: "Publicado",
    principle: "Escucha a tu comunidad: los comentarios son la bandeja de ideas del siguiente vídeo.",
    questions: ["¿Qué han pedido en los comentarios que pueda ser el siguiente vídeo?"],
    checklist: ["He apuntado en la bandeja las ideas que salen de los comentarios"],
    agent:
      "Eres un agente de cierre. Ayuda a extraer aprendizajes del vídeo publicado y apunta nuevas ideas con add_idea.",
  },
];

export function guideFor(stage: string) {
  return GUIDES.find((g) => g.stage === stage) ?? GUIDES[0];
}
