"use client";

import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  addEdge,
  getNodesBounds,
  getViewportForBounds,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useViewport,
  type Connection,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/style.css";
import { toPng } from "html-to-image";
import {
  CheckSquareIcon,
  ChevronDownIcon,
  CircleIcon,
  DiamondIcon,
  DownloadIcon,
  FilmIcon,
  FrameIcon,
  Grid3x3Icon,
  HandIcon,
  ImageIcon,
  LinkIcon,
  MapIcon,
  MinusIcon,
  MousePointer2Icon,
  PlusIcon,
  Redo2Icon,
  SquareIcon,
  StickyNoteIcon,
  TypeIcon,
  Undo2Icon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PromptDialog } from "@/components/app/dialogs";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Board, Scene } from "@/lib/types";
import { edgeTypes } from "./edges";
import { nodeTypes } from "./nodes";
import { BoardActionsContext, uid, withLock, youtubeId, type BoardActions } from "./shared";

type Tool = "select" | "hand" | "sticky" | "text" | "shape" | "frame" | "checklist";
type ShapeKind = "rect" | "ellipse" | "diamond";
const PLACING: Tool[] = ["sticky", "text", "shape", "frame", "checklist"];
const CLIP_MARK = "ytboard/nodes@1";

const EDGE_DEFAULTS = {
  type: "labeled",
  markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18, color: "var(--ink-soft)" },
};

/* ── Serialización (lo que se guarda y lo que cuenta para deshacer) ── */

function cleanData(data: Record<string, unknown> | undefined) {
  if (!data) return {};
  const rest = { ...data };
  delete rest.editing;
  return rest;
}

function serialize(nodes: Node[], edges: Edge[]): Board {
  return {
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.type ?? "sticky",
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      data: cleanData(n.data),
      width: n.width,
      height: n.height,
      zIndex: n.zIndex,
      parentId: n.parentId,
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? null,
      targetHandle: e.targetHandle ?? null,
      type: e.type,
      data: cleanData(e.data),
    })),
  };
}

const sizeOf = (n: Node) => ({ w: n.width ?? n.measured?.width ?? 0, h: n.height ?? n.measured?.height ?? 0 });
const framesFirst = (ns: Node[]) => [...ns.filter((n) => n.type === "frame"), ...ns.filter((n) => n.type !== "frame")];

function absolute(n: Node, byId: Map<string, Node>) {
  const p = n.parentId ? byId.get(n.parentId) : undefined;
  return p ? { x: p.position.x + n.position.x, y: p.position.y + n.position.y } : n.position;
}

/** Mete en un marco los nodos cuyo centro cae dentro de él; los saca si quedan fuera. */
function reparent(ns: Node[], ids: Set<string> | null): Node[] {
  const byId = new Map(ns.map((n) => [n.id, n]));
  const frames = ns.filter((n) => n.type === "frame");
  let changed = false;
  const out = ns.map((n) => {
    if (n.type === "frame" || (ids && !ids.has(n.id))) return n;
    if (n.parentId && !byId.has(n.parentId)) {
      changed = true;
      return { ...n, parentId: undefined };
    }
    const abs = absolute(n, byId);
    const { w, h } = sizeOf(n);
    const cx = abs.x + w / 2;
    const cy = abs.y + h / 2;
    const target = frames
      .filter((f) => {
        const s = sizeOf(f);
        return cx >= f.position.x && cx <= f.position.x + s.w && cy >= f.position.y && cy <= f.position.y + s.h;
      })
      .sort((a, b) => sizeOf(a).w * sizeOf(a).h - sizeOf(b).w * sizeOf(b).h)[0];
    if (target?.id === n.parentId) return n;
    changed = true;
    return {
      ...n,
      parentId: target?.id,
      position: target ? { x: abs.x - target.position.x, y: abs.y - target.position.y } : abs,
    };
  });
  return changed ? framesFirst(out) : ns;
}

function hydrate(board: Board) {
  const nodes = reparent(framesFirst(board.nodes.map((n) => withLock({ ...n } as Node))), null);
  const edges = board.edges.map(
    (e) =>
      ({
        ...EDGE_DEFAULTS,
        ...e,
        type: e.type ?? "labeled",
        data: { ...e.data, label: e.data?.label ?? e.label },
      }) as Edge,
  );
  return { nodes, edges };
}

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
}

async function uploadImage(file: File) {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/uploads", { method: "POST", body: form });
  const r = await res.json();
  if (!res.ok) throw new Error(r.error ?? "No se pudo subir la imagen");
  const img = new Image();
  img.src = r.url;
  await img.decode().catch(() => {});
  const w = Math.min(480, img.naturalWidth || 320);
  const h = img.naturalWidth ? Math.round((w * img.naturalHeight) / img.naturalWidth) : 240;
  return { src: r.url as string, w, h, alt: file.name };
}

/* ── Barras ─────────────────────────────────────────────────────── */

function ToolButton({
  label,
  shortcut,
  active,
  onClick,
  children,
}: {
  label: string;
  shortcut?: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={label}
            aria-pressed={active}
            onClick={onClick}
            className={active ? "bg-ink text-paper hover:bg-ink hover:text-paper" : undefined}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="right">
        {label}
        {shortcut ? <kbd className="ml-1.5 rounded bg-paper/20 px-1 font-mono text-[10px]">{shortcut}</kbd> : null}
      </TooltipContent>
    </Tooltip>
  );
}

const SHAPE_ICONS = { rect: SquareIcon, ellipse: CircleIcon, diamond: DiamondIcon };
const SHAPE_NAMES = { rect: "Rectángulo", ellipse: "Elipse", diamond: "Rombo" };

/* ── Pizarra ────────────────────────────────────────────────────── */

type Props = { board: Board; scenes: Scene[]; onChange: (b: Board) => void };

function BoardInner({ board, scenes, onChange }: Props) {
  // Solo el tablero inicial: después manda el estado local (el padre remonta si llega un cambio externo).
  const [initial] = useState(() => hydrate(board));
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initial.edges);
  const rf = useReactFlow();
  const { zoom } = useViewport();
  const wrapper = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const focusId = useRef<string | null>(null);

  const [tool, setTool] = useState<Tool>("select");
  const [shapeKind, setShapeKind] = useState<ShapeKind>("rect");
  const [snap, setSnap] = useState(false);
  const [minimap, setMinimap] = useState(true);
  const [askingLink, setAskingLink] = useState(false);

  useEffect(() => {
    const id = focusId.current;
    if (!id) return;
    const el = wrapper.current?.querySelector<HTMLTextAreaElement | HTMLInputElement>(
      `.react-flow__node[data-id="${id}"] textarea, .react-flow__node[data-id="${id}"] input`,
    );
    if (el) {
      focusId.current = null;
      el.focus();
      el.select();
    }
  }, [nodes]);

  /* Historial: instantáneas serializadas; las ráfagas (teclear, redimensionar) cuentan como una. */
  const past = useRef<string[]>([]);
  const future = useRef<string[]>([]);
  const last = useRef(JSON.stringify(serialize(initial.nodes, initial.edges)));
  const lastPush = useRef(0);
  const applying = useRef(false);
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const syncHistory = useCallback(() => setHistory({ undo: past.current.length, redo: future.current.length }), []);

  useEffect(() => {
    if (nodes.some((n) => n.dragging)) return;
    const board = serialize(nodes, edges);
    const json = JSON.stringify(board);
    if (json === last.current) {
      applying.current = false;
      return;
    }
    if (!applying.current) {
      const now = Date.now();
      const prev = JSON.parse(last.current) as Board;
      const structural = prev.nodes.length !== board.nodes.length || prev.edges.length !== board.edges.length;
      if (structural || now - lastPush.current > 600) {
        past.current.push(last.current);
        if (past.current.length > 100) past.current.shift();
        future.current = [];
      }
      lastPush.current = now;
    }
    applying.current = false;
    last.current = json;
    onChange(board);
    syncHistory();
  }, [nodes, edges, onChange, syncHistory]);

  const restore = useCallback(
    (json: string) => {
      applying.current = true;
      last.current = json;
      const h = hydrate(JSON.parse(json) as Board);
      setNodes(h.nodes);
      setEdges(h.edges);
      syncHistory();
    },
    [setNodes, setEdges, syncHistory],
  );
  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (prev === undefined) return;
    future.current.push(last.current);
    restore(prev);
  }, [restore]);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (next === undefined) return;
    past.current.push(last.current);
    restore(next);
  }, [restore]);

  /* Posiciones */
  const center = useCallback(() => {
    const r = wrapper.current?.getBoundingClientRect();
    return rf.screenToFlowPosition({ x: (r?.left ?? 0) + (r?.width ?? 800) / 2, y: (r?.top ?? 0) + (r?.height ?? 600) / 2 });
  }, [rf]);
  const pointer = useCallback(() => (mouse.current ? rf.screenToFlowPosition(mouse.current) : center()), [rf, center]);

  /** Añade nodos centrados en `at`, los selecciona y los mete en el marco que corresponda. */
  const place = useCallback(
    (items: Omit<Node, "id" | "position">[], at = center()) => {
      const added = items.map((it, i) => {
        const w = (it.width as number) ?? 220;
        const h = (it.height as number) ?? 120;
        return { ...it, id: uid(), selected: true, position: { x: at.x - w / 2 + i * 24, y: at.y - h / 2 + i * 24 } } as Node;
      });
      setNodes((ns) =>
        reparent(
          [...ns.map((n) => (n.selected ? { ...n, selected: false } : n)), ...added],
          new Set(added.map((n) => n.id)),
        ),
      );
      if (added.length === 1) focusId.current = added[0].id;
    },
    [center, setNodes],
  );

  const nodeFor = useCallback(
    (t: Tool): Omit<Node, "id" | "position"> | null => {
      switch (t) {
        case "sticky":
          return { type: "sticky", width: 220, height: 200, data: { text: "", color: "yellow" } };
        case "text":
          return { type: "text", width: 320, height: 60, data: { text: "Título", size: 2 } };
        case "shape":
          return { type: "shape", width: shapeKind === "rect" ? 200 : 160, height: shapeKind === "rect" ? 120 : 160, data: { shape: shapeKind, color: "paper", text: "" } };
        case "frame":
          return { type: "frame", width: 560, height: 420, zIndex: -1, data: { title: "Marco", color: "#8a7f72" } };
        case "checklist":
          return { type: "checklist", width: 260, height: 220, data: { title: "Lista", items: [] } };
        default:
          return null;
      }
    },
    [shapeKind],
  );

  const addUrl = useCallback(
    (url: string, at?: { x: number; y: number }) => {
      if (youtubeId(url)) place([{ type: "youtube", width: 320, height: 225, data: { url } }], at);
      else place([{ type: "link", width: 300, height: 72, data: { url } }], at);
    },
    [place],
  );

  const addImages = useCallback(
    async (files: File[], at?: { x: number; y: number }) => {
      for (const f of files.filter((f) => f.type.startsWith("image/"))) {
        try {
          const img = await uploadImage(f);
          place([{ type: "image", width: img.w, height: img.h, data: { src: img.src, alt: img.alt } }], at);
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      }
    },
    [place],
  );

  /* Acciones que usan los nodos desde su barra flotante */
  const duplicate = useCallback(
    (ids: string[]) => {
      const ns = rf.getNodes();
      const pick = new Set(ids);
      // Un marco se duplica con todo su contenido.
      ns.forEach((n) => n.parentId && pick.has(n.parentId) && pick.add(n.id));
      if (!pick.size) return;
      const map = new Map<string, string>();
      pick.forEach((id) => map.set(id, uid()));
      const copies = ns
        .filter((n) => pick.has(n.id))
        .map((n) => {
          const nested = !!n.parentId && pick.has(n.parentId);
          return withLock({
            ...n,
            id: map.get(n.id)!,
            parentId: nested ? map.get(n.parentId!) : n.parentId,
            position: nested ? n.position : { x: n.position.x + 32, y: n.position.y + 32 },
            selected: !nested,
            data: { ...n.data, locked: false },
          } as Node);
        });
      const edgeCopies = rf
        .getEdges()
        .filter((e) => map.has(e.source) && map.has(e.target))
        .map((e) => ({ ...e, id: uid(), source: map.get(e.source)!, target: map.get(e.target)!, selected: false }));
      setNodes(framesFirst([...ns.map((n) => ({ ...n, selected: false })), ...copies]));
      if (edgeCopies.length) setEdges((es) => [...es, ...edgeCopies]);
    },
    [rf, setNodes, setEdges],
  );

  const remove = useCallback((ids: string[]) => rf.deleteElements({ nodes: ids.map((id) => ({ id })) }), [rf]);

  const actions = useMemo<BoardActions>(
    () => ({
      duplicate,
      remove,
      patchData: (id, data) => rf.updateNodeData(id, data),
      toggleLock: (id) =>
        setNodes((ns) => ns.map((n) => (n.id === id ? withLock({ ...n, data: { ...n.data, locked: !n.data.locked } }) : n))),
      bringToFront: (id) =>
        setNodes((ns) => {
          const me = ns.find((n) => n.id === id);
          if (!me) return ns;
          const peers = ns.filter((n) => (n.type === "frame") === (me.type === "frame"));
          const max = Math.max(...peers.map((n) => n.zIndex ?? 0));
          const z = me.type === "frame" ? Math.min(-1, max + 1) : max + 1;
          return ns.map((n) => (n.id === id ? { ...n, zIndex: z } : n));
        }),
      sendToBack: (id) =>
        setNodes((ns) => {
          const me = ns.find((n) => n.id === id);
          if (!me) return ns;
          const frame = me.type === "frame";
          const min = Math.min(...ns.filter((n) => (n.type === "frame") === frame).map((n) => n.zIndex ?? 0));
          return ns.map((n) => (n.id === id ? { ...n, zIndex: frame ? min - 1 : Math.max(0, min - 1) } : n));
        }),
    }),
    [duplicate, remove, rf, setNodes],
  );

  /* Copiar / pegar */
  const copySelection = useCallback(async () => {
    const sel = rf.getNodes().filter((n) => n.selected);
    if (!sel.length) return false;
    const ids = new Set(sel.map((n) => n.id));
    rf.getNodes().forEach((n) => n.parentId && ids.has(n.parentId) && ids.add(n.id));
    const picked = rf.getNodes().filter((n) => ids.has(n.id));
    const payload = {
      mark: CLIP_MARK,
      ...serialize(
        picked,
        rf.getEdges().filter((e) => ids.has(e.source) && ids.has(e.target)),
      ),
    };
    await navigator.clipboard.writeText(JSON.stringify(payload)).catch(() => {});
    toast(`${picked.length} ${picked.length === 1 ? "elemento copiado" : "elementos copiados"}`);
    return true;
  }, [rf]);

  const pasteBoard = useCallback(
    (clip: Board, at: { x: number; y: number }) => {
      const map = new Map(clip.nodes.map((n) => [n.id, uid()]));
      const tops = clip.nodes.filter((n) => !n.parentId || !map.has(n.parentId));
      const minX = Math.min(...tops.map((n) => n.position.x));
      const minY = Math.min(...tops.map((n) => n.position.y));
      const pasted = clip.nodes.map((n) => {
        const nested = n.parentId && map.has(n.parentId);
        return withLock({
          ...n,
          id: map.get(n.id)!,
          parentId: nested ? map.get(n.parentId!) : undefined,
          position: nested ? n.position : { x: at.x + n.position.x - minX, y: at.y + n.position.y - minY },
          selected: !nested,
        } as Node);
      });
      setNodes((ns) => reparent(framesFirst([...ns.map((n) => ({ ...n, selected: false })), ...pasted]), new Set(pasted.map((n) => n.id))));
      setEdges((es) => [
        ...es,
        ...clip.edges.map((e) => ({ ...EDGE_DEFAULTS, ...e, id: uid(), source: map.get(e.source)!, target: map.get(e.target)! }) as Edge),
      ]);
    },
    [setNodes, setEdges],
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target) || !e.clipboardData) return;
      const files = Array.from(e.clipboardData.files);
      const at = pointer();
      if (files.some((f) => f.type.startsWith("image/"))) {
        e.preventDefault();
        addImages(files, at);
        return;
      }
      const text = e.clipboardData.getData("text/plain").trim();
      if (!text) return;
      e.preventDefault();
      try {
        const clip = JSON.parse(text);
        if (clip?.mark === CLIP_MARK) return pasteBoard(clip as Board, at);
      } catch {}
      if (/^https?:\/\/\S+$/.test(text)) return addUrl(text, at);
      place([{ type: "sticky", width: 220, height: 200, data: { text, color: "yellow" } }], at);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [pointer, addImages, addUrl, pasteBoard, place]);

  /* Atajos de teclado */
  useEffect(() => {
    const keys: Record<string, Tool> = { v: "select", h: "hand", n: "sticky", t: "text", s: "shape", f: "frame", c: "checklist" };
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) {
        // Esc sale del texto para volver a usar los atajos.
        if (e.key === "Escape") (e.target as HTMLElement).blur();
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && k === "y") {
        e.preventDefault();
        redo();
      } else if (mod && k === "d") {
        e.preventDefault();
        duplicate(rf.getNodes().filter((n) => n.selected).map((n) => n.id));
      } else if (mod && k === "c") {
        copySelection();
      } else if (mod && k === "a") {
        e.preventDefault();
        setNodes((ns) => ns.map((n) => ({ ...n, selected: true })));
      } else if (!mod && !e.altKey && keys[k]) {
        setTool(keys[k]);
      } else if (e.key === "Escape") {
        setTool("select");
        setNodes((ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n)));
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [undo, redo, duplicate, copySelection, rf, setNodes]);

  const onConnect = useCallback(
    (c: Connection) => setEdges((es) => addEdge({ ...c, ...EDGE_DEFAULTS, id: uid(), data: {} }, es)),
    [setEdges],
  );

  const syncScenes = () => {
    const tech = rf.getNodes().find((n) => n.id === "frame-tecnico");
    const origin = tech ? { x: tech.position.x, y: tech.position.y + sizeOf(tech).h + 60 } : center();
    setNodes((ns) => [
      ...ns.filter((n) => n.type !== "scene"),
      ...scenes.map(
        (s, i) =>
          ({
            id: `scene-${s.id}`,
            type: "scene",
            position: { x: origin.x + (i % 2) * 280, y: origin.y + Math.floor(i / 2) * 190 },
            data: { ...s, n: i + 1 },
          }) as Node,
      ),
    ]);
    toast(scenes.length ? `${scenes.length} escenas colocadas bajo el guion técnico` : "Aún no hay escenas en el guion técnico");
  };

  const exportPng = async () => {
    const all = rf.getNodes();
    if (!all.length) return toast("La pizarra está vacía");
    const bounds = getNodesBounds(all);
    const width = Math.min(6000, Math.round(bounds.width + 160));
    const height = Math.min(6000, Math.round(bounds.height + 160));
    const vp = getViewportForBounds(bounds, width, height, 0.05, 2, 0.04);
    const el = wrapper.current?.querySelector<HTMLElement>(".react-flow__viewport");
    if (!el) return;
    try {
      const url = await toPng(el, {
        backgroundColor: getComputedStyle(document.body).backgroundColor,
        width,
        height,
        style: { width: `${width}px`, height: `${height}px`, transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})` },
        filter: (n) => !(n instanceof HTMLElement && n.classList.contains("react-flow__node-toolbar")),
        imagePlaceholder: "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==",
      });
      const a = document.createElement("a");
      a.href = url;
      a.download = "pizarra-ytboard.png";
      a.click();
    } catch {
      toast.error("No se pudo exportar la imagen");
    }
  };

  const ShapeIcon = SHAPE_ICONS[shapeKind];
  const placing = PLACING.includes(tool);

  return (
    <BoardActionsContext.Provider value={actions}>
      <div
        ref={wrapper}
        className={`h-full w-full ${placing ? "[&_.react-flow__pane]:!cursor-crosshair" : ""}`}
        onMouseMove={(e) => (mouse.current = { x: e.clientX, y: e.clientY })}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) e.preventDefault();
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          addImages(Array.from(e.dataTransfer.files), rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
        }}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).classList.contains("react-flow__pane")) {
            place([nodeFor("sticky")!], rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
          }
        }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeDragStop={(_e, _n, dragged) => setNodes((ns) => reparent(ns, new Set(dragged.map((d) => d.id))))}
          onPaneClick={(e) => {
            const item = nodeFor(tool);
            if (!item) return;
            place([item], rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
            setTool("select");
          }}
          onEdgeDoubleClick={(_e, edge) => rf.updateEdgeData(edge.id, { editing: true })}
          connectionMode={ConnectionMode.Loose}
          defaultEdgeOptions={EDGE_DEFAULTS}
          connectionLineStyle={{ stroke: "var(--red)", strokeWidth: 2 }}
          panOnDrag={tool === "hand" ? true : [1, 2]}
          selectionOnDrag={tool === "select"}
          selectionMode={SelectionMode.Partial}
          panOnScroll
          snapToGrid={snap}
          snapGrid={[22, 22]}
          zoomOnDoubleClick={false}
          minZoom={0.05}
          maxZoom={4}
          fitView
          deleteKeyCode={["Delete", "Backspace"]}
          className={tool === "hand" ? "[&_.react-flow__pane]:!cursor-grab" : undefined}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="var(--line)" />
          {minimap ? <MiniMap pannable zoomable position="bottom-right" className="!mb-16" /> : null}

          {/* Herramientas, en vertical como en Miro */}
          <Panel position="top-left">
            <div className="flex flex-col items-center gap-0.5 rounded-[12px] border-2 border-ink bg-card p-1 shadow-hard">
              <ToolButton label="Seleccionar" shortcut="V" active={tool === "select"} onClick={() => setTool("select")}>
                <MousePointer2Icon />
              </ToolButton>
              <ToolButton label="Mover la pizarra (o mantén Espacio)" shortcut="H" active={tool === "hand"} onClick={() => setTool("hand")}>
                <HandIcon />
              </ToolButton>
              <Separator className="my-1 w-6" />
              <ToolButton label="Nota adhesiva" shortcut="N" active={tool === "sticky"} onClick={() => setTool("sticky")}>
                <StickyNoteIcon />
              </ToolButton>
              <ToolButton label="Texto" shortcut="T" active={tool === "text"} onClick={() => setTool("text")}>
                <TypeIcon />
              </ToolButton>
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Forma"
                            className={`relative ${tool === "shape" ? "bg-ink text-paper hover:bg-ink hover:text-paper" : ""}`}
                          />
                        }
                      />
                    }
                  >
                    <ShapeIcon />
                    <ChevronDownIcon className="absolute right-0.5 bottom-0.5 !size-2.5 opacity-60" />
                  </TooltipTrigger>
                  <TooltipContent side="right">
                    Forma <kbd className="ml-1.5 rounded bg-paper/20 px-1 font-mono text-[10px]">S</kbd>
                  </TooltipContent>
                </Tooltip>
                <DropdownMenuContent side="right" align="start">
                  {(Object.keys(SHAPE_ICONS) as ShapeKind[]).map((k) => {
                    const Icon = SHAPE_ICONS[k];
                    return (
                      <DropdownMenuItem
                        key={k}
                        onClick={() => {
                          setShapeKind(k);
                          setTool("shape");
                        }}
                      >
                        <Icon /> {SHAPE_NAMES[k]}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
              <ToolButton label="Marco" shortcut="F" active={tool === "frame"} onClick={() => setTool("frame")}>
                <FrameIcon />
              </ToolButton>
              <ToolButton label="Lista de tareas" shortcut="C" active={tool === "checklist"} onClick={() => setTool("checklist")}>
                <CheckSquareIcon />
              </ToolButton>
              <Separator className="my-1 w-6" />
              <ToolButton label="Imagen (también puedes pegarla o arrastrarla)" onClick={() => fileInput.current?.click()}>
                <ImageIcon />
              </ToolButton>
              <ToolButton label="Enlace o vídeo de YouTube" onClick={() => setAskingLink(true)}>
                <LinkIcon />
              </ToolButton>
              <ToolButton label={`Escenas del guion técnico (${scenes.length})`} onClick={syncScenes}>
                <FilmIcon />
              </ToolButton>
            </div>
          </Panel>

          {placing ? (
            <Panel position="top-center">
              <p className="rounded-full bg-ink px-3 py-1 text-xs font-semibold text-paper shadow-hard-sm">
                Haz clic en la pizarra para colocarlo · Esc para cancelar
              </p>
            </Panel>
          ) : null}

          {/* Historial, zoom y vista */}
          <Panel position="bottom-right">
            <div className="flex items-center gap-0.5 rounded-[12px] border-2 border-ink bg-card p-1 shadow-hard">
              <ToolButton label="Deshacer (Ctrl+Z)" onClick={undo}>
                <Undo2Icon className={history.undo ? "" : "opacity-40"} />
              </ToolButton>
              <ToolButton label="Rehacer (Ctrl+Shift+Z)" onClick={redo}>
                <Redo2Icon className={history.redo ? "" : "opacity-40"} />
              </ToolButton>
              <Separator orientation="vertical" className="mx-1 h-5" />
              <ToolButton label="Alejar" onClick={() => rf.zoomOut({ duration: 150 })}>
                <MinusIcon />
              </ToolButton>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button variant="ghost" size="sm" className="w-14 tabular-nums" onClick={() => rf.fitView({ duration: 250, padding: 0.1 })} />
                  }
                >
                  {Math.round(zoom * 100)}%
                </TooltipTrigger>
                <TooltipContent>Ver todo</TooltipContent>
              </Tooltip>
              <ToolButton label="Acercar" onClick={() => rf.zoomIn({ duration: 150 })}>
                <PlusIcon />
              </ToolButton>
              <Separator orientation="vertical" className="mx-1 h-5" />
              <ToolButton label={snap ? "Quitar ajuste a la rejilla" : "Ajustar a la rejilla"} active={snap} onClick={() => setSnap((v) => !v)}>
                <Grid3x3Icon />
              </ToolButton>
              <ToolButton label={minimap ? "Ocultar minimapa" : "Mostrar minimapa"} active={minimap} onClick={() => setMinimap((v) => !v)}>
                <MapIcon />
              </ToolButton>
              <ToolButton label="Exportar como PNG" onClick={exportPng}>
                <DownloadIcon />
              </ToolButton>
            </div>
          </Panel>

          <Panel position="bottom-left">
            <p className="font-hand text-base text-muted-foreground">
              doble clic: nota · arrastra desde un punto para conectar · rueda: mover · Ctrl+rueda: zoom
            </p>
          </Panel>
        </ReactFlow>

        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          hidden
          onChange={(e) => {
            addImages(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <PromptDialog
          open={askingLink}
          onOpenChange={setAskingLink}
          title="Enlace o referencia"
          description="Un vídeo de YouTube aparece con su miniatura; cualquier otra web, como tarjeta de enlace."
          label="URL"
          placeholder="https://…"
          submitLabel="Añadir a la pizarra"
          validate={(v) => (/^https?:\/\/\S+$/.test(v.trim()) ? null : "Escribe una URL completa (https://…)")}
          onSubmit={(v) => addUrl(v)}
        />
      </div>
    </BoardActionsContext.Provider>
  );
}

export default function BoardCanvas(props: Props) {
  return (
    <ReactFlowProvider>
      <BoardInner {...props} />
    </ReactFlowProvider>
  );
}
