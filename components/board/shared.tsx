"use client";

import { createContext, useContext } from "react";
import type { Node } from "@xyflow/react";

/** Papel de notas y rellenos de formas: tonos cálidos que conviven con el crema. */
export const PAPER_COLORS: Record<string, { fill: string; name: string }> = {
  yellow: { fill: "#fbe3a1", name: "amarillo" },
  pink: { fill: "#f6cdd3", name: "rosa" },
  blue: { fill: "#cfdcef", name: "azul" },
  green: { fill: "#cfe6d3", name: "verde" },
  purple: { fill: "#ddd3ee", name: "lila" },
  // Papel y tinta siguen al tema: en pizarra se invierten.
  paper: { fill: "var(--card-paper)", name: "papel" },
  red: { fill: "#c8102e", name: "rojo" },
  ink: { fill: "var(--ink)", name: "tinta" },
};
export const STICKY_KEYS = ["yellow", "pink", "blue", "green", "purple"];
export const SHAPE_KEYS = ["paper", "yellow", "pink", "blue", "green", "purple", "red", "ink"];
/** Franja de color de los marcos (los de las fases del método). */
export const FRAME_COLORS = ["#8a7f72", "#c27c0e", "#3b6fb6", "#7c5cbf", "#d8344d", "#2f9466", "#2a8fa3", "#c8102e"];

/** Color del texto sobre cada relleno de forma. */
export function textOn(key: string) {
  if (key === "red") return "#ffffff";
  if (key === "ink") return "var(--paper)";
  if (key === "paper") return "var(--ink)";
  return "#1c1a18";
}

export function youtubeId(url: string) {
  const m = url.match(/(?:youtu\.be\/|v=|shorts\/|embed\/)([\w-]{11})/);
  return m?.[1] ?? null;
}

export const uid = () => crypto.randomUUID().slice(0, 8);

export type BoardActions = {
  duplicate: (ids: string[]) => void;
  remove: (ids: string[]) => void;
  bringToFront: (id: string) => void;
  sendToBack: (id: string) => void;
  toggleLock: (id: string) => void;
  patchData: (id: string, data: Record<string, unknown>) => void;
};

export const BoardActionsContext = createContext<BoardActions | null>(null);

export function useBoardActions() {
  const ctx = useContext(BoardActionsContext);
  if (!ctx) throw new Error("useBoardActions fuera de la pizarra");
  return ctx;
}

/** Los nodos bloqueados no se arrastran ni se borran. */
export function withLock(n: Node): Node {
  const locked = !!n.data?.locked;
  return { ...n, draggable: !locked, deletable: !locked };
}
