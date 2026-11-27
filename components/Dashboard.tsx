"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowRightIcon, BookOpenIcon, CalendarIcon, FilmIcon, GripVerticalIcon, ListTodoIcon, PlusIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { AppBar } from "@/components/app/AppBar";
import { MainNav } from "@/components/app/MainNav";
import { KindBadge } from "@/components/app/plan-ui";
import { KIND_HINT, type VideoKind } from "@/lib/planning";
import { ConfirmDialog, PromptDialog } from "@/components/app/dialogs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { setWorkflowCache, useWorkflow } from "@/hooks/use-workflow";
import { moveStageTo } from "@/lib/workflow";
import type { Idea, ProjectSummary } from "@/lib/types";

const rtf = new Intl.RelativeTimeFormat("es", { numeric: "auto" });
function timeAgo(iso: string) {
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [["minute", 60], ["hour", 3600], ["day", 86400], ["week", 604800], ["month", 2592000]];
  let unit: Intl.RelativeTimeFormatUnit = "second";
  let div = 1;
  for (const [u, d] of steps) if (Math.abs(s) >= d) [unit, div] = [u, d];
  return unit === "second" ? "ahora" : rtf.format(Math.round(s / div), unit);
}

type Pending = { kind: "idea"; item: Idea } | { kind: "project"; item: ProjectSummary } | null;

export default function Dashboard() {
  const router = useRouter();
  const workflow = useWorkflow();
  const STAGES = workflow?.stages ?? [];
  // Arrastrar columnas (desde el asa de la cabecera) reordena el flujo y se guarda al soltar.
  const [colArmed, setColArmed] = useState<string | null>(null);
  const [colDrag, setColDrag] = useState<string | null>(null);
  const [colSlot, setColSlot] = useState<number | null>(null);
  const endColDrag = () => {
    setColArmed(null);
    setColDrag(null);
    setColSlot(null);
  };
  const dropColumn = async (slot: number) => {
    if (!workflow || !colDrag) return endColDrag();
    const stages = moveStageTo(workflow.stages, colDrag, slot);
    endColDrag();
    if (stages === workflow.stages) return;
    const prev = workflow;
    setWorkflowCache({ stages });
    const res = await fetch("/api/workflow", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workflow: { stages } }) });
    if (!res.ok) {
      setWorkflowCache(prev);
      toast.error("No se pudo guardar el nuevo orden");
    } else {
      setWorkflowCache(await res.json());
      toast("Orden de fases guardado");
    }
  };
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [draft, setDraft] = useState("");
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [newKind, setNewKind] = useState<VideoKind>("ligero");
  const [pendingDelete, setPendingDelete] = useState<Pending>(null);

  const load = useCallback(async () => {
    const [p, i] = await Promise.all([
      fetch("/api/projects", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/ideas", { cache: "no-store" }).then((r) => r.json()),
    ]);
    setProjects(p);
    setIdeas(i);
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 0);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  const createVideo = async (title: string) => {
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, stage: creating ?? STAGES[0]?.id, kind: newKind }),
    });
    router.push(`/p/${(await res.json()).id}`);
  };

  const addIdea = async () => {
    if (!draft.trim()) return;
    await fetch("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: draft }),
    });
    setDraft("");
    toast("Idea apuntada");
    load();
  };

  const promote = async (id: string) => {
    const res = await fetch(`/api/ideas/${id}`, { method: "POST" });
    router.push(`/p/${(await res.json()).id}`);
  };

  const moveTo = async (projectId: string, stage: string) => {
    setProjects((ps) => ps.map((p) => (p.id === projectId ? { ...p, stage } : p)));
    await fetch(`/api/projects/${projectId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage }),
    });
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const url =
      pendingDelete.kind === "idea" ? `/api/ideas/${pendingDelete.item.id}` : `/api/projects/${pendingDelete.item.id}`;
    await fetch(url, { method: "DELETE" });
    toast(pendingDelete.kind === "idea" ? "Idea borrada" : "Vídeo borrado");
    load();
  };

  return (
    <div className="flex h-screen flex-col">
      <AppBar>
        <MainNav current="/" />
        <div className="ml-auto flex items-center gap-2">
          <div className="relative max-sm:hidden">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Buscar vídeos"
              placeholder="Buscar vídeo…"
              className="w-56 pl-8"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Button onClick={() => setCreating(STAGES[0]?.id ?? "")}>
            <PlusIcon data-icon="inline-start" /> Nuevo vídeo
          </Button>
        </div>
      </AppBar>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-80 shrink-0 flex-col border-r-2 border-ink bg-background/80 max-md:hidden">
          <div className="space-y-3 p-5">
            <div>
              <p className="eyebrow">Bandeja de ideas</p>
              <h2 className="font-hand text-2xl leading-tight font-bold">Di que sí por la anécdota</h2>
            </div>
            <Textarea
              rows={3}
              placeholder="Apunta la anécdota antes de que se escape… (Ctrl+Enter)"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) addIdea();
              }}
            />
            <Button variant="outline" className="w-full" onClick={addIdea} disabled={!draft.trim()}>
              Apuntar idea
            </Button>
          </div>
          <ScrollArea className="min-h-0 flex-1">
            <ul className="space-y-2.5 px-5 pb-5">
              {ideas.map((i) => (
                <li key={i.id} className="group rounded-[10px] border border-line bg-card p-3 text-sm">
                  <p className="font-serif whitespace-pre-wrap text-ink-soft">{i.text}</p>
                  <div className="mt-2 flex items-center">
                    <Button variant="link" size="xs" className="px-0" onClick={() => promote(i.id)}>
                      Convertir en vídeo <ArrowRightIcon data-icon="inline-end" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      className="ml-auto opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                      aria-label="Borrar idea"
                      onClick={() => setPendingDelete({ kind: "idea", item: i })}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                </li>
              ))}
              {!ideas.length ? (
                <li className="pt-6 text-center text-sm text-muted-foreground">
                  <span className="block text-acento">♦ ♦ ♦</span>
                  La bandeja está vacía.
                </li>
              ) : null}
            </ul>
          </ScrollArea>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <div className="px-6 pt-6 pb-2">
            <p className="eyebrow">Tus vídeos</p>
            <h1 className="font-heading text-3xl font-extrabold tracking-tight">Primero la historia, luego la técnica.</h1>
            <p className="text-sm text-muted-foreground">Arrastra cada vídeo a la fase en la que está.</p>
          </div>
          <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto px-6 pt-3 pb-6">
            {STAGES.map((stage, i) => {
              const q = query.trim().toLowerCase();
            const items = projects.filter((p) => p.stage === stage.id && (!q || p.title.toLowerCase().includes(q)));
              return (
                <section
                  key={stage.id}
                  aria-label={stage.label}
                  draggable={colArmed === stage.id}
                  onDragStart={(e) => {
                    if (colArmed !== stage.id) return;
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", stage.id);
                    setColDrag(stage.id);
                  }}
                  onDragEnd={endColDrag}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (colDrag) {
                      const r = e.currentTarget.getBoundingClientRect();
                      setColSlot(e.clientX < r.left + r.width / 2 ? i : i + 1);
                    } else setOver(stage.id);
                  }}
                  onDragLeave={() => setOver(null)}
                  onDrop={() => {
                    if (colDrag) {
                      if (colSlot !== null) dropColumn(colSlot);
                      return;
                    }
                    if (dragging) moveTo(dragging, stage.id);
                    setDragging(null);
                    setOver(null);
                  }}
                  className={`relative flex w-64 shrink-0 flex-col rounded-[14px] border-2 border-dashed transition-[colors,opacity] ${
                    over === stage.id && !colDrag ? "border-acento bg-acento-soft/40" : "border-line bg-paper-2/40"
                  } ${colDrag === stage.id ? "opacity-40" : ""}`}
                >
                  {colDrag && colDrag !== stage.id && colSlot === i && STAGES[i - 1]?.id !== colDrag ? (
                    <span aria-hidden className="absolute top-2 bottom-2 -left-[10px] w-1 rounded-full bg-acento" />
                  ) : null}
                  {colDrag && colDrag !== stage.id && colSlot === i + 1 && i === STAGES.length - 1 ? (
                    <span aria-hidden className="absolute top-2 bottom-2 -right-[10px] w-1 rounded-full bg-acento" />
                  ) : null}
                  <header className="flex items-center gap-2 px-3 pt-3 pb-2">
                    <span
                      aria-hidden
                      title="Arrastra para mover la columna"
                      className="-ml-1 cursor-grab touch-none text-muted-foreground select-none hover:text-foreground active:cursor-grabbing"
                      onPointerDown={() => setColArmed(stage.id)}
                      onPointerUp={() => !colDrag && setColArmed(null)}
                    >
                      <GripVerticalIcon className="size-4" />
                    </span>
                    <span className="size-2.5 rounded-full" style={{ background: stage.color }} />
                    <h2 className="font-heading text-[0.95rem] font-bold">{stage.label}</h2>
                    <Badge variant="secondary" className="ml-auto">
                      {items.length}
                    </Badge>
                    <Button variant="ghost" size="icon-xs" aria-label={`Nuevo vídeo en ${stage.label}`} onClick={() => setCreating(stage.id)}>
                      <PlusIcon />
                    </Button>
                  </header>
                  <div className="flex-1 space-y-3 overflow-y-auto px-3 pt-1 pb-3">
                    {items.map((p) => (
                      <article
                        key={p.id}
                        draggable
                        onDragStart={(e) => {
                          e.stopPropagation();
                          setDragging(p.id);
                        }}
                        className="group relative cursor-grab rounded-[12px] border-2 border-ink bg-card p-3 shadow-hard transition-transform hover:-translate-x-px hover:-translate-y-px active:cursor-grabbing"
                      >
                        <Link href={`/p/${p.id}`} className="block pr-6 font-heading text-base leading-snug font-bold hover:text-acento">
                          {p.title}
                        </Link>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                          aria-label={`Borrar ${p.title}`}
                          onClick={() => setPendingDelete({ kind: "project", item: p })}
                        >
                          <Trash2Icon />
                        </Button>
                        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                          <KindBadge kind={p.kind} />
                          {p.format === "short" ? <Badge variant="secondary">Short</Badge> : null}
                          {p.publishDate && !p.publishedAt ? (
                            <span className="flex items-center gap-1 whitespace-nowrap" title="Fecha de publicación planeada">
                              <CalendarIcon className="size-3" />
                              {new Date(`${p.publishDate}T12:00`).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}
                            </span>
                          ) : null}
                          <span className="flex items-center gap-1" title="Escenas del guion técnico">
                            <FilmIcon className="size-3" /> {p.scenes}
                          </span>
                          {p.notes ? (
                            <span className="flex items-center gap-1" title="Notas de investigación">
                              <BookOpenIcon className="size-3" /> {p.notes}
                            </span>
                          ) : null}
                          {p.linked ? (
                            <span className="flex items-center" title="Vinculado con Todoist">
                              <ListTodoIcon className="size-3 text-acento" />
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-2.5 flex items-center gap-2">
                          <Progress value={p.progress} className="min-w-0 flex-1" aria-label="Progreso de la checklist" />
                          <span className="shrink-0 text-[11px] whitespace-nowrap text-muted-foreground" title={new Date(p.updatedAt).toLocaleString("es-ES")}>
                            {timeAgo(p.updatedAt)}
                          </span>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </main>
      </div>

      <PromptDialog
        open={creating !== null}
        onOpenChange={(o) => !o && setCreating(null)}
        title={creating && creating !== STAGES[0]?.id ? `Nuevo vídeo en «${STAGES.find((s) => s.id === creating)?.label}»` : "Nuevo vídeo"}
        description="Un título provisional basta: el guion narrativo viene después."
        label="Título"
        placeholder="Cómo casi me estafan con un piso"
        submitLabel="Crear vídeo"
        validate={(v) => (v.trim() ? null : "Ponle al menos un título provisional")}
        onSubmit={createVideo}
      >
        <div className="grid gap-2">
          <span className="text-sm font-medium">Tipo de vídeo</span>
          <div className="grid grid-cols-2 gap-2">
            {(["ligero", "ensayo"] as VideoKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setNewKind(k)}
                aria-pressed={newKind === k}
                className={`rounded-[10px] border-2 p-2.5 text-left ${newKind === k ? "border-ink bg-card shadow-hard-sm" : "border-line hover:border-ink/50"}`}
              >
                <KindBadge kind={k} />
                <span className="mt-1 block text-xs text-muted-foreground">{KIND_HINT[k]}</span>
              </button>
            ))}
          </div>
        </div>
      </PromptDialog>
      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(o) => !o && setPendingDelete(null)}
        title={pendingDelete?.kind === "idea" ? "¿Borrar esta idea?" : `¿Borrar «${pendingDelete?.item && "title" in pendingDelete.item ? pendingDelete.item.title : ""}»?`}
        description={
          pendingDelete?.kind === "idea"
            ? "Desaparece de la bandeja. No se puede deshacer."
            : "Se borran su lienzo, su guion y sus checklists. No se puede deshacer."
        }
        onConfirm={confirmDelete}
      />
    </div>
  );
}
