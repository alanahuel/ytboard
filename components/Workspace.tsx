"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeftIcon, CalendarIcon, CheckIcon, ListTodoIcon, LoaderIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { AppBar } from "@/components/app/AppBar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KIND_HINT, KIND_LABEL, type VideoKind } from "@/lib/planning";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkflow } from "@/hooks/use-workflow";
import type { Board, NoteRef, Project, Script } from "@/lib/types";
import type { ProjectPatch } from "@/lib/db";
import Canvas from "./board/Board";
import GuidePanel from "./GuidePanel";
import ResearchPanel from "./ResearchPanel";
import ScriptEditor from "./ScriptEditor";
import TasksPanel from "./TasksPanel";

type Tab = "lienzo" | "guion" | "investigacion" | "tareas" | "guia";
const TABS: Tab[] = ["lienzo", "guion", "investigacion", "tareas", "guia"];

export default function Workspace({ id }: { id: string }) {
  const [project, setProject] = useState<Project | null>(null);
  const [missing, setMissing] = useState(false);
  const initialTab = useSearchParams().get("tab");
  const [tab, setTab] = useState<Tab>(TABS.includes(initialTab as Tab) ? (initialTab as Tab) : "lienzo");
  const workflow = useWorkflow();
  const [canvasKey, setCanvasKey] = useState(0);
  const [status, setStatus] = useState<"guardado" | "guardando" | "error">("guardado");

  const pending = useRef<ProjectPatch>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSaved = useRef<string>("");

  const load = useCallback(
    () =>
      fetch(`/api/projects/${id}`, { cache: "no-store" }).then(async (res) => {
        if (res.status === 404) return setMissing(true);
        const p = (await res.json()) as Project;
        lastSaved.current = p.updatedAt;
        setProject(p);
      }),
    [id],
  );

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/projects/${id}`, { cache: "no-store" }).then(async (res) => {
      if (cancelled) return;
      if (res.status === 404) return setMissing(true);
      const p = (await res.json()) as Project;
      lastSaved.current = p.updatedAt;
      setProject(p);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const flush = useCallback(async () => {
    timer.current = null;
    const body = pending.current;
    pending.current = {};
    if (!Object.keys(body).length) return;
    setStatus("guardando");
    try {
      const res = await fetch(`/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        keepalive: true,
      });
      if (!res.ok) throw new Error(String(res.status));
      const saved = (await res.json()) as Project & { todoistWarning?: string };
      lastSaved.current = saved.updatedAt;
      setStatus("guardado");
      if (saved.todoistWarning) toast.error(`Todoist: ${saved.todoistWarning}`);
      // La fase o la checklist pueden cambiar en el servidor al sincronizar.
      setProject((cur) => (cur ? { ...cur, todoist: saved.todoist } : cur));
    } catch {
      setStatus("error");
    }
  }, [id]);

  const patch = useCallback(
    (p: ProjectPatch, local = true) => {
      if (local) {
        setProject((cur) => (cur ? { ...cur, ...p, publishDate: p.publishDate === null ? undefined : (p.publishDate ?? cur.publishDate), script: { ...cur.script, ...p.script } } : cur));
      }
      pending.current = {
        ...pending.current,
        ...p,
        script: p.script || pending.current.script ? { ...pending.current.script, ...p.script } : undefined,
      };
      if (!pending.current.script) delete pending.current.script;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, 700);
    },
    [flush],
  );

  // Recoge cambios hechos desde fuera (agentes por MCP) cuando no hay ediciones locales pendientes.
  useEffect(() => {
    const iv = setInterval(async () => {
      if (document.hidden || timer.current) return;
      const res = await fetch(`/api/projects/${id}`, { cache: "no-store" });
      if (!res.ok) return;
      const p = (await res.json()) as Project;
      if (p.updatedAt !== lastSaved.current && !timer.current) {
        lastSaved.current = p.updatedAt;
        setProject(p);
        setCanvasKey((k) => k + 1);
        toast("Cambios recibidos de un agente");
      }
    }, 3000);
    return () => clearInterval(iv);
  }, [id]);

  useEffect(() => {
    const beforeUnload = () => {
      if (timer.current) {
        clearTimeout(timer.current);
        flush();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [flush]);

  const onBoard = useCallback((board: Board) => patch({ board }), [patch]);
  const onScript = useCallback((script: Partial<Script>) => patch({ script }), [patch]);

  /** Lleva una nota de Obsidian a la pizarra como tarjeta (y cambia a la pestaña Lienzo). */
  const noteToBoard = (note: NoteRef & { snippet?: string; uri?: string | null }) => {
    if (!project) return;
    const top = Math.max(0, ...project.board.nodes.filter((n) => !n.parentId).map((n) => n.position.y + (n.height ?? 200)));
    const board: Board = {
      ...project.board,
      nodes: [
        ...project.board.nodes,
        {
          id: crypto.randomUUID().slice(0, 8),
          type: "obsidian",
          position: { x: 0, y: top + 80 },
          width: 300,
          height: 150,
          data: { path: note.path, title: note.title, snippet: note.snippet ?? "", uri: note.uri ?? null },
        },
      ],
    };
    patch({ board });
    setCanvasKey((k) => k + 1);
    setTab("lienzo");
    toast("Nota añadida a la pizarra");
  };

  /** Recarga tras una sincronización con Todoist (puede haber cambiado fase o checklist). */
  const reloadFromServer = useCallback(async () => {
    if (timer.current) await flush();
    await load();
  }, [flush, load]);

  if (missing)
    return (
      <div className="flex h-screen flex-col">
        <AppBar />
        <div className="m-auto text-center">
          <p className="text-acento">♦ ♦ ♦</p>
          <p className="font-heading text-2xl font-bold">Este vídeo no existe</p>
          <Button variant="link" nativeButton={false} render={<Link href="/" />}>
            Volver al tablero
          </Button>
        </div>
      </div>
    );
  if (!project)
    return (
      <div className="grid h-screen place-items-center text-muted-foreground">
        <LoaderIcon className="animate-spin" />
      </div>
    );

  const STAGES = workflow?.stages ?? [];
  const stageItems = Object.fromEntries(STAGES.map((s) => [s.id, s.label]));
  const formatItems = { largo: "Vídeo largo", short: "Short / Reel" };

  return (
    <div className="flex h-screen flex-col">
      <AppBar>
        <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/" />}>
          <ArrowLeftIcon data-icon="inline-start" /> Tablero
        </Button>
        <input
          aria-label="Título del vídeo"
          title={project.title}
          className="min-w-48 flex-1 rounded-md bg-transparent px-1 font-heading text-xl font-bold tracking-tight outline-none focus-visible:bg-paper-2"
          value={project.title}
          onChange={(e) => patch({ title: e.target.value })}
        />
        <Select items={stageItems} value={project.stage} onValueChange={(v) => v && patch({ stage: v })}>
          <SelectTrigger aria-label="Fase" className="w-48">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: STAGES.find((s) => s.id === project.stage)?.color }} />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STAGES.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                <span className="size-2 rounded-full" style={{ background: s.color }} />
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select items={KIND_LABEL} value={project.kind} onValueChange={(v) => v && patch({ kind: v as VideoKind })}>
          <SelectTrigger aria-label="Tipo de vídeo" className="w-32" title={KIND_HINT[project.kind]}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ensayo">Ensayo</SelectItem>
            <SelectItem value="ligero">Ligero</SelectItem>
          </SelectContent>
        </Select>
        <label className="flex items-center gap-1.5" title="Fecha de publicación planeada">
          <CalendarIcon className="size-4 text-muted-foreground" />
          <Input
            type="date"
            aria-label="Fecha de publicación"
            className="w-38"
            value={project.publishDate ?? ""}
            onChange={(e) => patch({ publishDate: e.target.value || null })}
          />
        </label>
        <Select items={formatItems} value={project.format} onValueChange={(v) => v && patch({ format: v as Project["format"] })}>
          <SelectTrigger aria-label="Formato" className="w-36 max-2xl:hidden">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="largo">Vídeo largo</SelectItem>
            <SelectItem value="short">Short / Reel</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={() => setTab("tareas")}>
          <ListTodoIcon data-icon="inline-start" className={project.todoist?.cardId ? "text-acento" : undefined} />
          {project.todoist ? "Tareas" : "Vincular Todoist"}
        </Button>
        <span
          className={`flex w-24 items-center justify-end gap-1 text-xs ${status === "error" ? "text-acento" : "text-muted-foreground"}`}
          aria-live="polite"
        >
          {status === "guardando" ? (
            <>
              <LoaderIcon className="size-3 animate-spin" /> Guardando
            </>
          ) : status === "error" ? (
            <>
              <TriangleAlertIcon className="size-3" /> Sin guardar
            </>
          ) : (
            <>
              <CheckIcon className="size-3" /> Guardado
            </>
          )}
        </span>
      </AppBar>
      <div className="border-b-2 border-ink bg-background px-4 py-2 md:px-6">
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList variant="pill">
            <TabsTrigger value="lienzo">Lienzo</TabsTrigger>
            <TabsTrigger value="guion">Guion</TabsTrigger>
            <TabsTrigger value="investigacion">
              Investigación{project.notes.length ? <span className="text-xs opacity-60">{project.notes.length}</span> : null}
            </TabsTrigger>
            <TabsTrigger value="tareas">Tareas</TabsTrigger>
            <TabsTrigger value="guia">Guías y agentes</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <main className="relative min-h-0 flex-1 overflow-auto">
        {tab === "lienzo" ? (
          <Canvas key={canvasKey} board={project.board} scenes={project.script.scenes} onChange={onBoard} />
        ) : tab === "guion" ? (
          <ScriptEditor script={project.script} onChange={onScript} />
        ) : tab === "investigacion" ? (
          <ResearchPanel project={project} onNotes={(notes) => patch({ notes })} onToBoard={noteToBoard} />
        ) : tab === "tareas" ? (
          <TasksPanel project={project} workflow={workflow} onSynced={reloadFromServer} />
        ) : (
          <GuidePanel project={project} onChecks={(checks) => patch({ checks })} />
        )}
      </main>
    </div>
  );
}
