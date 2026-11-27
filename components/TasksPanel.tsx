"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarIcon, ExternalLinkIcon, FolderKanbanIcon, LoaderIcon, PlusIcon, RefreshCwIcon, SendIcon, UnlinkIcon } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/dialogs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Project, TodoistLink } from "@/lib/types";
import type { Workflow } from "@/lib/workflow";

type Task = { id: string; content: string; due: { date: string; string?: string } | null; section_id: string | null; completed_at?: string | null };
type View = {
  configured: boolean;
  boardProjectId?: string;
  link?: TodoistLink;
  card?: { id: string; content: string } | null;
  cardSection?: string;
  sections: { id: string; name: string }[];
  active: Task[];
  completed: Task[];
  pulled: { stage?: string; checked: string[]; unchecked: string[] };
  created?: number;
  error?: string;
};
type Card = { id: string; content: string; sectionName?: string; linked: boolean; subtasks: number; subproject?: { id: string; name: string } };
type BoardData = { cards: Card[]; subprojects: { id: string; name: string }[] };

const NEW = "__new";
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const words = (s: string) => new Set(fold(s).split(/[^a-z0-9]+/).filter((w) => w.length > 3));
function likeness(a: string, b: string) {
  const wa = words(a);
  let n = 0;
  for (const w of words(b)) if (wa.has(w)) n++;
  return n;
}

type Props = { project: Project; workflow: Workflow | null; onSynced: () => void };

export default function TasksPanel({ project, workflow, onSynced }: Props) {
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);
  const [board, setBoard] = useState<BoardData | null>(null);
  const [cardChoice, setCardChoice] = useState<string>(NEW);
  const [mode, setMode] = useState<TodoistLink["mode"]>(project.format === "short" ? "subtasks" : "subtasks");
  const [subChoice, setSubChoice] = useState<string>(NEW);
  const [content, setContent] = useState("");
  const [due, setDue] = useState("");
  const [section, setSection] = useState<string>("");
  const [unlinking, setUnlinking] = useState(false);

  const apply = useCallback(
    (v: View) => {
      setView(v);
      const p = v.pulled;
      if (p && (p.stage || p.checked.length || p.unchecked.length)) {
        const parts = [
          p.stage ? `fase → ${p.stage}` : "",
          p.checked.length ? `${p.checked.length} completadas` : "",
          p.unchecked.length ? `${p.unchecked.length} reabiertas` : "",
        ].filter(Boolean);
        toast(`Desde Todoist: ${parts.join(", ")}`);
        onSynced();
      }
    },
    [onSynced],
  );

  const sync = useCallback(async () => {
    setBusy(true);
    const res = await fetch(`/api/projects/${project.id}/todoist`, { cache: "no-store" });
    const r = await res.json();
    setBusy(false);
    if (!res.ok) return setView((v) => ({ ...(v ?? { configured: true, sections: [], active: [], completed: [], pulled: { checked: [], unchecked: [] } }), error: r.error }));
    apply(r);
  }, [project.id, apply]);

  useEffect(() => {
    const t = setTimeout(sync, 0);
    return () => clearTimeout(t);
  }, [sync]);

  // Sin vínculo: cargar tarjetas del tablero para elegir.
  const needsLink = view?.configured && view.boardProjectId && !view.link;
  useEffect(() => {
    if (!needsLink) return;
    let cancel = false;
    fetch("/api/todoist/board")
      .then((r) => r.json())
      .then((b: BoardData) => {
        if (cancel || !b.cards) return;
        setBoard(b);
        const best = b.cards
          .filter((c) => !c.linked)
          .map((c) => ({ c, n: likeness(project.title, c.content) }))
          .sort((x, y) => y.n - x.n)[0];
        if (best && best.n >= 2) {
          setCardChoice(best.c.id);
          if (best.c.subproject) {
            setMode("subproject");
            setSubChoice(best.c.subproject.id);
          }
        }
      });
    return () => {
      cancel = true;
    };
  }, [needsLink, project.title]);

  const act = async (body: object, ok?: string) => {
    setBusy(true);
    const res = await fetch(`/api/projects/${project.id}/todoist`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const r = await res.json();
    setBusy(false);
    if (!res.ok) {
      toast.error(r.error);
      return false;
    }
    apply(r);
    if (ok) toast.success(typeof r.created === "number" ? `${ok}: ${r.created}` : ok);
    return true;
  };

  const checklistKeyOf = useMemo(() => {
    const m = new Map<string, string>();
    Object.entries(view?.link?.taskMap ?? {}).forEach(([k, t]) => m.set(t, k));
    return m;
  }, [view?.link?.taskMap]);
  const stageLabel = (key: string) => workflow?.stages.find((s) => s.id === key.split(":")[0])?.label;
  const pendingChecklist = useMemo(() => {
    if (!workflow) return 0;
    let n = 0;
    for (const s of workflow.stages) s.guide.checklist.forEach((_, i) => !project.checks[`${s.id}:${i}`] && !view?.link?.taskMap[`${s.id}:${i}`] && n++);
    return n;
  }, [workflow, project.checks, view?.link?.taskMap]);

  /* ── Estados previos ── */
  if (!view)
    return (
      <div className="grid h-full place-items-center text-muted-foreground">
        <LoaderIcon className="animate-spin" />
      </div>
    );
  if (!view.configured || !view.boardProjectId)
    return (
      <Empty
        title={!view.configured ? "Conecta Todoist" : "Elige tu tablero de YouTube"}
        text={
          !view.configured
            ? "Pega tu token en Ajustes y cada vídeo quedará unido a su tarjeta y sus tareas."
            : "Indica en Ajustes qué proyecto de Todoist es el tablero del canal y en qué sección va cada fase."
        }
      />
    );

  /* ── Vincular ── */
  if (!view.link) {
    const cards = (board?.cards ?? []).filter((c) => !c.linked);
    const cardItems = { [NEW]: `Crear tarjeta «${project.title}»`, ...Object.fromEntries(cards.map((c) => [c.id, c.content])) };
    const subItems = { [NEW]: "Crear subproyecto con una sección por fase", ...Object.fromEntries((board?.subprojects ?? []).map((s) => [s.id, s.name])) };
    return (
      <div className="mx-auto max-w-[720px] px-6 py-10">
        <p className="eyebrow">Todoist</p>
        <h1 className="font-heading text-3xl font-bold tracking-tight">Vincular este vídeo</h1>
        <p className="mt-1 mb-6 font-serif text-[1.05rem] text-ink-soft italic">
          Una tarjeta por vídeo en el tablero de YouTube: se moverá de sección cuando cambie la fase. Las acciones, como subtareas o en un subproyecto si es un ensayo.
        </p>
        <div className="naipe grid gap-5 p-6">
          <div className="grid gap-2">
            <Label>Tarjeta en el tablero</Label>
            {board ? (
              <Select items={cardItems} value={cardChoice} onValueChange={(v) => v && setCardChoice(v)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NEW}>
                    <PlusIcon /> Crear tarjeta «{project.title}»
                  </SelectItem>
                  {cards.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.content}
                      {c.sectionName ? <Badge variant="secondary">{c.sectionName}</Badge> : null}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <LoaderIcon className="size-4 animate-spin text-muted-foreground" />
            )}
          </div>
          <div className="grid gap-2">
            <Label>Dónde viven las acciones</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ["subtasks", "Subtareas de la tarjeta", "Vídeos cortos: tarjeta + subtareas."],
                  ["subproject", "Subproyecto propio", "Ensayos grandes: la tarjeta enlaza a un subproyecto con sus fases."],
                ] as const
              ).map(([m, title, hint]) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`rounded-[10px] border-2 p-3 text-left ${mode === m ? "border-ink bg-card shadow-hard-sm" : "border-line hover:border-ink/50"}`}
                >
                  <span className="block font-heading font-bold">{title}</span>
                  <span className="block text-sm text-muted-foreground">{hint}</span>
                </button>
              ))}
            </div>
          </div>
          {mode === "subproject" ? (
            <div className="grid gap-2">
              <Label>Subproyecto</Label>
              <Select items={subItems} value={subChoice} onValueChange={(v) => v && setSubChoice(v)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(subItems).map(([id, name]) => (
                    <SelectItem key={id} value={id}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="flex justify-end">
            <Button
              disabled={busy || !board}
              onClick={() =>
                act(
                  {
                    action: "link",
                    cardId: cardChoice === NEW ? undefined : cardChoice,
                    createCard: cardChoice === NEW,
                    mode,
                    subprojectId: mode === "subproject" && subChoice !== NEW ? subChoice : undefined,
                    createSubproject: mode === "subproject" && subChoice === NEW,
                  },
                  "Vídeo vinculado con Todoist",
                ).then((ok) => ok && onSynced())
              }
            >
              {busy ? <LoaderIcon className="animate-spin" data-icon="inline-start" /> : null} Vincular
            </Button>
          </div>
        </div>
      </div>
    );
  }

  /* ── Vinculado ── */
  const link = view.link;
  const groups =
    link.mode === "subproject"
      ? [
          ...view.sections.map((s) => ({ id: s.id, name: s.name, tasks: view.active.filter((t) => t.section_id === s.id) })),
          { id: "", name: "Sin sección", tasks: view.active.filter((t) => !t.section_id || !view.sections.some((s) => s.id === t.section_id)) },
        ].filter((g) => g.tasks.length || g.id)
      : [{ id: "", name: "", tasks: view.active }];
  const sectionItems = { "": "Sin sección", ...Object.fromEntries(view.sections.map((s) => [s.id, s.name])) };

  return (
    <div className="mx-auto max-w-[820px] px-6 py-10">
      <p className="eyebrow">Todoist</p>
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <h1 className="mr-auto font-heading text-3xl font-bold tracking-tight">Tareas del vídeo</h1>
        <Button variant="ghost" size="sm" onClick={sync} disabled={busy}>
          <RefreshCwIcon data-icon="inline-start" className={busy ? "animate-spin" : undefined} /> Sincronizar
        </Button>
      </div>
      {view.error ? <p className="mb-4 rounded-[10px] border-2 border-acento bg-acento-soft px-4 py-2 text-sm">{view.error}</p> : null}

      <div className="naipe mb-8 flex flex-wrap items-center gap-3 p-5">
        <FolderKanbanIcon className="size-5 text-acento" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-heading text-lg font-bold">{view.card?.content ?? (link.cardId ? "Tarjeta completada o borrada" : "Sin tarjeta")}</p>
          <p className="text-sm text-muted-foreground">
            {view.cardSection ? `Sección ${view.cardSection} · ` : ""}
            {link.mode === "subproject" ? `Acciones en «${link.subprojectName ?? "subproyecto"}»` : "Acciones como subtareas"}
          </p>
        </div>
        {link.cardId && view.card ? (
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={`https://app.todoist.com/app/task/${link.cardId}`} target="_blank" rel="noreferrer" />}>
            Tarjeta <ExternalLinkIcon data-icon="inline-end" />
          </Button>
        ) : null}
        {link.subprojectId ? (
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={`https://app.todoist.com/app/project/${link.subprojectId}`} target="_blank" rel="noreferrer" />}>
            Subproyecto <ExternalLinkIcon data-icon="inline-end" />
          </Button>
        ) : null}
        <Button variant="ghost" size="icon-sm" aria-label="Desvincular" onClick={() => setUnlinking(true)}>
          <UnlinkIcon />
        </Button>
      </div>

      <form
        className="mb-8 flex flex-wrap items-center gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!content.trim()) return;
          if (await act({ action: "createTask", content, due_string: due, section_id: section || undefined }, "Tarea creada")) {
            setContent("");
            setDue("");
          }
        }}
      >
        <Input className="min-w-60 flex-1" placeholder="Nueva tarea para este vídeo" value={content} onChange={(e) => setContent(e.target.value)} />
        <div className="relative">
          <CalendarIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="w-36 pl-8" placeholder="mañana, viernes…" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Fecha (en lenguaje natural)" />
        </div>
        {link.mode === "subproject" && view.sections.length ? (
          <Select items={sectionItems} value={section} onValueChange={(v) => setSection(v ?? "")}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(sectionItems).map(([id, name]) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <Button type="submit" disabled={busy || !content.trim()}>
          <PlusIcon data-icon="inline-start" /> Añadir
        </Button>
      </form>

      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g.id || "all"}>
            {g.name ? <p className="eyebrow mb-2">{g.name}</p> : null}
            <ul className="space-y-1.5">
              {g.tasks.map((t) => (
                <TaskRow key={t.id} task={t} checklist={checklistKeyOf.get(t.id) ? stageLabel(checklistKeyOf.get(t.id)!) : undefined} onToggle={(done) => act({ action: "toggle", taskId: t.id, done })} />
              ))}
              {!g.tasks.length ? <li className="text-sm text-muted-foreground">Nada pendiente.</li> : null}
            </ul>
          </section>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-3 rounded-[12px] border-2 border-dashed border-line p-4">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          {pendingChecklist
            ? `${pendingChecklist} puntos de la checklist todavía no tienen tarea. Al pasarlos, cerrarlos en Todoist los marca aquí y al revés.`
            : "Toda la checklist pendiente ya tiene su tarea en Todoist."}
        </p>
        <Button variant="outline" disabled={busy || !pendingChecklist} onClick={() => act({ action: "pushChecklist" }, "Tareas creadas desde la checklist")}>
          <SendIcon data-icon="inline-start" /> Checklist → Todoist
        </Button>
      </div>

      {view.completed.length ? (
        <details className="mt-8">
          <summary className="eyebrow cursor-pointer">Completadas (90 días) · {view.completed.length}</summary>
          <ul className="mt-3 space-y-1.5">
            {view.completed.map((t) => (
              <TaskRow key={t.id} task={t} done checklist={checklistKeyOf.get(t.id) ? stageLabel(checklistKeyOf.get(t.id)!) : undefined} onToggle={(d) => act({ action: "toggle", taskId: t.id, done: d })} />
            ))}
          </ul>
        </details>
      ) : null}

      <ConfirmDialog
        open={unlinking}
        onOpenChange={setUnlinking}
        title="¿Desvincular de Todoist?"
        description="El vídeo deja de mover su tarjeta y de sincronizar tareas. En Todoist no se borra nada."
        confirmLabel="Desvincular"
        onConfirm={() => act({ action: "unlink" }, "Desvinculado").then(() => onSynced())}
      />
    </div>
  );
}

function TaskRow({ task, done, checklist, onToggle }: { task: Task; done?: boolean; checklist?: string; onToggle: (done: boolean) => void }) {
  return (
    <li className="flex items-center gap-3 rounded-[10px] border border-line bg-card px-3 py-2">
      <Checkbox checked={!!done} onCheckedChange={(v) => onToggle(v === true)} aria-label={done ? "Reabrir" : "Completar"} />
      <span className={`min-w-0 flex-1 text-sm ${done ? "text-muted-foreground line-through" : ""}`}>{task.content}</span>
      {checklist ? <Badge variant="outline">checklist · {checklist}</Badge> : null}
      {task.due ? (
        <Badge variant="secondary">
          <CalendarIcon /> {task.due.string || task.due.date}
        </Badge>
      ) : null}
    </li>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="m-auto max-w-md py-20 text-center">
      <p className="text-acento">♦ ♦ ♦</p>
      <p className="font-heading text-2xl font-bold">{title}</p>
      <p className="mt-2 text-muted-foreground">{text}</p>
      <Button className="mt-4" nativeButton={false} render={<Link href="/ajustes" />}>
        Ir a Ajustes
      </Button>
    </div>
  );
}
