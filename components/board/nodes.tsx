"use client";

import { Handle, NodeResizer, NodeToolbar, Position, useReactFlow, type NodeProps } from "@xyflow/react";
import {
  ArrowDownToLineIcon,
  BookOpenIcon,
  ArrowUpToLineIcon,
  ClapperboardIcon,
  CopyIcon,
  ExternalLinkIcon,
  GlobeIcon,
  LockIcon,
  MinusIcon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
  UnlockIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SCENE_KINDS } from "@/lib/method";
import type { Scene } from "@/lib/types";
import { FRAME_COLORS, PAPER_COLORS, SHAPE_KEYS, STICKY_KEYS, textOn, uid, useBoardActions, youtubeId } from "./shared";

/* ── Piezas comunes ─────────────────────────────────────────────── */

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left];

/** Un punto de conexión por lado; en modo «loose» todos sirven de origen y destino. */
function Handles() {
  return (
    <>
      {SIDES.map((p) => (
        <Handle key={p} id={p} type="source" position={p} className="board-handle" />
      ))}
    </>
  );
}

function ToolButton({ label, onClick, children, active }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            aria-pressed={active}
            className={active ? "bg-paper-2" : undefined}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function Swatches({ keys, value, onPick }: { keys: string[]; value: string; onPick: (k: string) => void }) {
  return (
    <div className="flex items-center gap-1 px-1">
      {keys.map((k) => {
        const fill = PAPER_COLORS[k]?.fill ?? k;
        return (
          <button
            key={k}
            aria-label={`Color ${PAPER_COLORS[k]?.name ?? k}`}
            onClick={() => onPick(k)}
            className={`size-5 rounded-full border border-ink/30 transition-transform hover:scale-110 ${value === k ? "ring-2 ring-ink ring-offset-1 ring-offset-card" : ""}`}
            style={{ background: fill }}
          />
        );
      })}
    </div>
  );
}

/**
 * Barra flotante sobre el nodo seleccionado (como en Miro):
 * color, extras del tipo, duplicar, orden, bloqueo y borrar.
 */
function SelectionBar({ id, selected, locked, extra }: { id: string; selected: boolean; locked: boolean; extra?: React.ReactNode }) {
  const a = useBoardActions();
  return (
    <NodeToolbar isVisible={selected} position={Position.Top} offset={12}>
      <div className="nodrag flex items-center gap-0.5 rounded-[10px] border-2 border-ink bg-card p-1 shadow-hard">
        {extra ? (
          <>
            {extra}
            <Separator orientation="vertical" className="mx-1 h-5" />
          </>
        ) : null}
        <ToolButton label="Duplicar (Ctrl+D)" onClick={() => a.duplicate([id])}>
          <CopyIcon />
        </ToolButton>
        <ToolButton label="Traer al frente" onClick={() => a.bringToFront(id)}>
          <ArrowUpToLineIcon />
        </ToolButton>
        <ToolButton label="Enviar al fondo" onClick={() => a.sendToBack(id)}>
          <ArrowDownToLineIcon />
        </ToolButton>
        <ToolButton label={locked ? "Desbloquear" : "Bloquear"} onClick={() => a.toggleLock(id)} active={locked}>
          {locked ? <LockIcon /> : <UnlockIcon />}
        </ToolButton>
        {!locked ? (
          <ToolButton label="Borrar (Supr)" onClick={() => a.remove([id])}>
            <Trash2Icon className="text-acento" />
          </ToolButton>
        ) : null}
      </div>
    </NodeToolbar>
  );
}

function EditableText({
  id,
  value,
  className,
  placeholder = "Escribe…",
  fit = false,
  style,
}: {
  style?: React.CSSProperties;
  id: string;
  value: string;
  className?: string;
  placeholder?: string;
  /** Altura según el contenido (texto centrado en formas) en vez de ocupar todo el nodo. */
  fit?: boolean;
}) {
  const { updateNodeData } = useReactFlow();
  return (
    <textarea
      className={`nodrag nowheel w-full resize-none ${fit ? "max-h-full [field-sizing:content]" : "h-full"} bg-transparent outline-none placeholder:opacity-50 ${className ?? ""}`}
      style={style}
      value={value}
      placeholder={placeholder}
      onChange={(e) => updateNodeData(id, { text: e.target.value })}
    />
  );
}

function LockBadge({ locked }: { locked: boolean }) {
  return locked ? <LockIcon className="absolute top-1.5 right-1.5 size-3 opacity-50" /> : null;
}

/* ── Nodos ──────────────────────────────────────────────────────── */

export function StickyNode({ id, data, selected }: NodeProps) {
  const a = useBoardActions();
  const key = String(data.color ?? "yellow");
  const locked = !!data.locked;
  return (
    <div
      className="relative h-full w-full rounded-[4px] border border-[#1c1a18]/15 p-3 font-hand text-xl leading-snug text-[#1c1a18] shadow-[2px_3px_0_rgba(28,26,24,0.18)]"
      style={{ background: PAPER_COLORS[key]?.fill ?? PAPER_COLORS.yellow.fill }}
    >
      <NodeResizer isVisible={selected && !locked} minWidth={120} minHeight={80} />
      <SelectionBar
        id={id}
        selected={selected}
        locked={locked}
        extra={<Swatches keys={STICKY_KEYS} value={key} onPick={(c) => a.patchData(id, { color: c })} />}
      />
      <Handles />
      <LockBadge locked={locked} />
      <EditableText id={id} value={String(data.text ?? "")} />
    </div>
  );
}

const TEXT_SIZES = ["text-base", "text-xl", "text-3xl", "text-5xl"];

export function TextNode({ id, data, selected }: NodeProps) {
  const a = useBoardActions();
  const size = Math.min(3, Math.max(0, Number(data.size ?? 2)));
  const locked = !!data.locked;
  return (
    <div className={`relative h-full w-full font-heading font-bold tracking-tight text-foreground ${TEXT_SIZES[size]}`}>
      <NodeResizer isVisible={selected && !locked} minWidth={80} minHeight={30} />
      <SelectionBar
        id={id}
        selected={selected}
        locked={locked}
        extra={
          <>
            <ToolButton label="Más pequeño" onClick={() => a.patchData(id, { size: Math.max(0, size - 1) })}>
              <MinusIcon />
            </ToolButton>
            <ToolButton label="Más grande" onClick={() => a.patchData(id, { size: Math.min(3, size + 1) })}>
              <PlusIcon />
            </ToolButton>
          </>
        }
      />
      <Handles />
      <EditableText id={id} value={String(data.text ?? "")} className="leading-tight" />
    </div>
  );
}

export function ShapeNode({ id, data, selected }: NodeProps) {
  const a = useBoardActions();
  const key = String(data.color ?? "paper");
  const shape = String(data.shape ?? "rect");
  const fill = PAPER_COLORS[key]?.fill ?? PAPER_COLORS.paper.fill;
  const locked = !!data.locked;
  return (
    <div className="relative h-full w-full">
      <NodeResizer isVisible={selected && !locked} minWidth={60} minHeight={40} />
      <SelectionBar
        id={id}
        selected={selected}
        locked={locked}
        extra={<Swatches keys={SHAPE_KEYS} value={key} onPick={(c) => a.patchData(id, { color: c })} />}
      />
      <Handles />
      <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {shape === "ellipse" ? (
          <ellipse cx="50" cy="50" rx="49" ry="49" fill={fill} stroke="var(--ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        ) : shape === "diamond" ? (
          <polygon points="50,1 99,50 50,99 1,50" fill={fill} stroke="var(--ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        ) : (
          <rect x="1" y="1" width="98" height="98" rx="6" fill={fill} stroke="var(--ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      <div className={`absolute inset-0 grid place-items-center ${shape === "diamond" ? "px-[22%] py-[22%]" : "p-3"}`}>
        <EditableText
          id={id}
          value={String(data.text ?? "")}
          placeholder=""
          fit
          className="text-center text-sm font-semibold"
          style={{ color: textOn(key) }}
        />
      </div>
    </div>
  );
}

export function FrameNode({ id, data, selected }: NodeProps) {
  const a = useBoardActions();
  const { updateNodeData } = useReactFlow();
  const color = String(data.color ?? "#8a7f72");
  const locked = !!data.locked;
  return (
    <div className="relative h-full w-full rounded-[14px] border-2 border-ink bg-card/70 shadow-hard-lg">
      <NodeResizer isVisible={selected && !locked} minWidth={200} minHeight={150} />
      <SelectionBar
        id={id}
        selected={selected}
        locked={locked}
        extra={<Swatches keys={FRAME_COLORS} value={color} onPick={(c) => a.patchData(id, { color: c })} />}
      />
      <LockBadge locked={locked} />
      <div className="rounded-t-[12px] border-b-2 border-dashed border-line px-5 py-4">
        <span className="mb-1 block h-1 w-10 rounded-full" style={{ background: color }} />
        <input
          className="nodrag w-full bg-transparent font-heading text-xl font-bold tracking-tight text-foreground outline-none"
          value={String(data.title ?? "")}
          onChange={(e) => updateNodeData(id, { title: e.target.value })}
        />
        {data.subtitle ? <p className="mt-1 font-serif text-sm leading-snug text-ink-soft italic">{String(data.subtitle)}</p> : null}
      </div>
    </div>
  );
}

export function ImageNode({ id, data, selected }: NodeProps) {
  const locked = !!data.locked;
  return (
    <div className="relative h-full w-full overflow-hidden rounded-[10px] border-2 border-ink bg-card shadow-hard">
      <NodeResizer isVisible={selected && !locked} minWidth={80} minHeight={60} keepAspectRatio />
      <SelectionBar id={id} selected={selected} locked={locked} />
      <Handles />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={String(data.src)} alt={String(data.alt ?? "")} draggable={false} className="h-full w-full object-cover" />
    </div>
  );
}

export function YoutubeNode({ id, data, selected }: NodeProps) {
  const vid = youtubeId(String(data.url ?? ""));
  const locked = !!data.locked;
  return (
    <div className="relative h-full w-full overflow-hidden rounded-[10px] border-2 border-ink bg-card shadow-hard">
      <NodeResizer isVisible={selected && !locked} minWidth={200} minHeight={150} keepAspectRatio />
      <SelectionBar id={id} selected={selected} locked={locked} />
      <Handles />
      {vid ? (
        <a href={String(data.url)} target="_blank" rel="noreferrer" className="nodrag block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`} alt="" className="w-full" draggable={false} />
        </a>
      ) : null}
      <p className="truncate px-2.5 py-1.5 text-xs text-muted-foreground">{String(data.title ?? data.url ?? "")}</p>
    </div>
  );
}

export function LinkNode({ id, data, selected }: NodeProps) {
  const url = String(data.url ?? "");
  let host = url;
  try {
    host = new URL(url).host;
  } catch {}
  const locked = !!data.locked;
  return (
    <div className="relative flex h-full w-full items-center gap-3 rounded-[10px] border-2 border-ink bg-card p-3 shadow-hard">
      <NodeResizer isVisible={selected && !locked} minWidth={200} minHeight={60} />
      <SelectionBar id={id} selected={selected} locked={locked} />
      <Handles />
      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-paper-2">
        <GlobeIcon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{host}</p>
        <p className="truncate text-xs text-muted-foreground">{url}</p>
      </div>
      <a href={url} target="_blank" rel="noreferrer" className="nodrag text-muted-foreground hover:text-acento" aria-label="Abrir enlace">
        <ExternalLinkIcon className="size-4" />
      </a>
    </div>
  );
}

type Item = { id: string; text: string; done: boolean };

export function ChecklistNode({ id, data, selected }: NodeProps) {
  const { updateNodeData } = useReactFlow();
  const [draft, setDraft] = useState("");
  const items = (data.items as Item[] | undefined) ?? [];
  const set = (next: Item[]) => updateNodeData(id, { items: next });
  const done = items.filter((i) => i.done).length;
  const locked = !!data.locked;
  return (
    <div className="relative flex h-full w-full flex-col rounded-[12px] border-2 border-ink bg-card p-3 shadow-hard">
      <NodeResizer isVisible={selected && !locked} minWidth={200} minHeight={120} />
      <SelectionBar id={id} selected={selected} locked={locked} />
      <Handles />
      <div className="mb-2 flex items-baseline gap-2">
        <input
          className="nodrag min-w-0 flex-1 bg-transparent font-heading text-base font-bold outline-none"
          value={String(data.title ?? "")}
          placeholder="Lista"
          onChange={(e) => updateNodeData(id, { title: e.target.value })}
        />
        <span className="text-xs text-muted-foreground tabular-nums">
          {done}/{items.length}
        </span>
      </div>
      <ul className="nodrag nowheel min-h-0 flex-1 space-y-1.5 overflow-y-auto">
        {items.map((it) => (
          <li key={it.id} className="group flex items-center gap-2 text-sm">
            <Checkbox checked={it.done} onCheckedChange={(v) => set(items.map((x) => (x.id === it.id ? { ...x, done: v === true } : x)))} />
            <input
              className={`min-w-0 flex-1 bg-transparent outline-none ${it.done ? "text-muted-foreground line-through" : ""}`}
              value={it.text}
              onChange={(e) => set(items.map((x) => (x.id === it.id ? { ...x, text: e.target.value } : x)))}
            />
            <button
              aria-label="Quitar"
              className="opacity-0 group-hover:opacity-60 hover:opacity-100"
              onClick={() => set(items.filter((x) => x.id !== it.id))}
            >
              <XIcon className="size-3" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="nodrag mt-2 flex items-center gap-2 border-t border-dashed border-line pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          set([...items, { id: uid(), text: draft.trim(), done: false }]);
          setDraft("");
        }}
      >
        <PlusIcon className="size-3.5 text-muted-foreground" />
        <input
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          placeholder="Añadir y pulsar Intro"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      </form>
    </div>
  );
}

export function SceneNode({ id, data, selected }: NodeProps) {
  const s = data as unknown as Scene & { n: number; locked?: boolean };
  const kind = SCENE_KINDS.find((k) => k.id === s.kind) ?? SCENE_KINDS[0];
  return (
    <div
      className="w-[260px] rounded-[10px] border-2 border-l-[6px] border-ink bg-card p-3 text-xs shadow-hard"
      style={{ borderLeftColor: kind.color }}
    >
      <SelectionBar id={id} selected={selected} locked={!!s.locked} />
      <Handles />
      <p className="eyebrow mb-1 !text-[0.62rem]" style={{ color: kind.color }}>
        Escena {s.n} · {kind.label}
      </p>
      {s.shot ? (
        <p className="flex items-center gap-1 text-muted-foreground italic">
          <ClapperboardIcon className="size-3" /> {s.shot}
        </p>
      ) : null}
      <p className="my-1.5 font-serif text-sm whitespace-pre-wrap text-foreground">{s.dialogue || "—"}</p>
      {s.effect ? (
        <p className="flex items-center gap-1 text-muted-foreground">
          <SparklesIcon className="size-3" /> {s.effect}
        </p>
      ) : null}
    </div>
  );
}

/** Nota de Obsidian llevada a la pizarra desde la pestaña Investigación. */
export function ObsidianNode({ id, data, selected }: NodeProps) {
  const locked = !!data.locked;
  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[12px] border-2 border-ink bg-card p-3 shadow-hard">
      <NodeResizer isVisible={selected && !locked} minWidth={200} minHeight={90} />
      <SelectionBar id={id} selected={selected} locked={locked} />
      <Handles />
      <p className="eyebrow mb-1 flex items-center gap-1 !text-[0.62rem]">
        <BookOpenIcon className="size-3" /> Obsidian
      </p>
      <p className="font-heading text-base leading-snug font-bold">{String(data.title ?? "")}</p>
      {data.snippet ? <p className="mt-1 line-clamp-3 font-serif text-xs text-ink-soft">{String(data.snippet)}</p> : null}
      {data.uri ? (
        <a href={String(data.uri)} className="nodrag mt-auto self-end pt-1 text-xs font-semibold text-acento hover:underline">
          Abrir en Obsidian ↗
        </a>
      ) : null}
    </div>
  );
}

export const nodeTypes = {
  obsidian: ObsidianNode,
  sticky: StickyNode,
  text: TextNode,
  shape: ShapeNode,
  frame: FrameNode,
  image: ImageNode,
  youtube: YoutubeNode,
  link: LinkNode,
  checklist: ChecklistNode,
  scene: SceneNode,
};
