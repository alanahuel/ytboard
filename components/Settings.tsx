"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpenIcon,
  CalendarClockIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DownloadIcon,
  GripVerticalIcon,
  ListTodoIcon,
  PlusIcon,
  RotateCcwIcon,
  SparklesIcon,
  Trash2Icon,
  WorkflowIcon,
} from "lucide-react";
import { toast } from "sonner";
import { AppBar } from "@/components/app/AppBar";
import { MainNav } from "@/components/app/MainNav";
import { KindBadge } from "@/components/app/plan-ui";
import { KIND_LABEL, WEEKDAYS, type Planning, type VideoKind } from "@/lib/planning";
import { ConfirmDialog } from "@/components/app/dialogs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { setWorkflowCache } from "@/hooks/use-workflow";
import type { ProjectSummary, TodoistConfig } from "@/lib/types";
import { STAGE_COLORS, STAGE_TEMPLATES, defaultWorkflow, moveStageTo, uniqueStageId, type Stage, type Workflow } from "@/lib/workflow";

type SettingsData = {
  todoist: { configured: boolean; fromEnv: boolean; config: TodoistConfig };
  obsidian: { vault: string | null; name: string | null; notes: number };
  planning: Planning;
};
type TdProject = { id: string; name: string; parent_id: string | null };
type TdSection = { id: string; name: string };
type Card = { id: string; content: string; sectionName?: string; linked: boolean; subtasks: number; subproject?: { id: string; name: string } };

const NONE = "__none";

function Section({ icon: Icon, eyebrow, title, children, description }: { icon: React.ElementType; eyebrow: string; title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="naipe mb-10 p-7">
      <div className="mb-5 flex items-start gap-3">
        <Icon className="mt-1 size-5 text-acento" />
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2 className="font-heading text-2xl font-bold tracking-tight">{title}</h2>
          <p className="mt-1 max-w-[64ch] font-serif text-ink-soft italic">{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

const lines = (s: string[]) => s.join("\n");
const unlines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Propuesta de correspondencia fase → sección por nombre (IDEA, PREPARACIÓN, GRABACIÓN…). */
function autoMap(stages: Stage[], sections: TdSection[]) {
  const map: Record<string, string> = {};
  const find = (re: RegExp) => sections.find((s) => re.test(fold(s.name)))?.id;
  for (const st of stages) {
    const l = fold(st.label);
    const direct = sections.find((s) => fold(s.name).includes(l) || l.includes(fold(s.name)));
    const id =
      direct?.id ??
      (/(narrativ|tecnic|visual|retencion|investig|titulo|enfoque|guion)/.test(l) ? find(/prepar|guion/) : undefined) ??
      (/(revision)/.test(l) ? find(/publica/) : undefined);
    if (id) map[st.id] = id;
  }
  return map;
}

export default function Settings() {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [wf, setWf] = useState<Workflow | null>(null);
  const [saved, setSaved] = useState<string>("");
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Stage | null>(null);
  const [moveTo, setMoveTo] = useState<Record<string, string>>({});
  const [resetting, setResetting] = useState(false);
  // Arrastrar y soltar fases: solo se arrastra desde el asa, para no interferir con los campos.
  const [armed, setArmed] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [slot, setSlot] = useState<number | null>(null);

  const [token, setToken] = useState("");
  const [tdProjects, setTdProjects] = useState<{ projects: TdProject[]; suggested: string[] } | null>(null);
  const [sections, setSections] = useState<TdSection[]>([]);
  const [cards, setCards] = useState<Card[] | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [vault, setVault] = useState("");

  const loadSettings = useCallback(async () => {
    const s = (await (await fetch("/api/settings", { cache: "no-store" })).json()) as SettingsData;
    setSettings(s);
    setVault(s.obsidian.vault ?? "");
    return s;
  }, []);

  useEffect(() => {
    let cancel = false;
    Promise.all([
      fetch("/api/workflow", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/projects", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/settings", { cache: "no-store" }).then((r) => r.json()),
    ]).then(([w, p, s]) => {
      if (cancel) return;
      setWf(w);
      setSaved(JSON.stringify(w));
      setProjects(p);
      setSettings(s);
      setVault(s.obsidian.vault ?? "");
    });
    return () => {
      cancel = true;
    };
  }, []);

  /* ── Todoist ── */
  const boardId = settings?.todoist.config.boardProjectId;
  useEffect(() => {
    if (!settings?.todoist.configured) return;
    let cancel = false;
    fetch("/api/todoist/projects")
      .then(async (r) => (r.ok ? r.json() : Promise.reject((await r.json()).error)))
      .then((d) => !cancel && setTdProjects(d))
      .catch((e) => toast.error(String(e)));
    return () => {
      cancel = true;
    };
  }, [settings?.todoist.configured]);

  useEffect(() => {
    if (!boardId || !settings?.todoist.configured) return;
    let cancel = false;
    fetch(`/api/todoist/sections?project_id=${boardId}`)
      .then((r) => r.json())
      .then((d) => !cancel && Array.isArray(d) && setSections(d));
    return () => {
      cancel = true;
    };
  }, [boardId, settings?.todoist.configured]);

  const putSettings = async (body: object, ok?: string) => {
    const res = await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const r = await res.json();
    if (!res.ok) {
      toast.error(r.error);
      await loadSettings();
      return false;
    }
    setSettings(r);
    if (ok) toast.success(ok);
    return true;
  };

  const saveMap = (sectionMap: Record<string, string>) => putSettings({ todoist: { sectionMap } });

  const loadCards = async () => {
    const res = await fetch("/api/todoist/board");
    const r = await res.json();
    if (!res.ok) return toast.error(r.error);
    setCards(r.cards);
    setPick(new Set(r.cards.filter((c: Card) => !c.linked).map((c: Card) => c.id)));
  };

  const importCards = async () => {
    const res = await fetch("/api/todoist/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cardIds: [...pick] }) });
    const r = await res.json();
    if (!res.ok) return toast.error(r.error);
    toast.success(`${r.created.length} vídeos importados y vinculados`);
    setCards(null);
    setProjects(await (await fetch("/api/projects", { cache: "no-store" })).json());
  };

  /* ── Flujo ── */
  const dirty = wf ? JSON.stringify(wf) !== saved : false;
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    projects.forEach((p) => (c[p.stage] = (c[p.stage] ?? 0) + 1));
    return c;
  }, [projects]);

  const updateStage = (id: string, patch: Omit<Partial<Stage>, "guide"> & { guide?: Partial<Stage["guide"]> }) =>
    setWf((w) =>
      w && { stages: w.stages.map((s) => (s.id === id ? { ...s, ...patch, guide: { ...s.guide, ...patch.guide } } : s)) },
    );
  const move = (i: number, d: number) =>
    setWf((w) => {
      if (!w) return w;
      const j = i + d;
      if (j < 0 || j >= w.stages.length) return w;
      const st = [...w.stages];
      [st[i], st[j]] = [st[j], st[i]];
      return { stages: st };
    });
  const endDrag = () => {
    setArmed(null);
    setDragId(null);
    setSlot(null);
  };
  const dropAt = (target: number) => {
    if (dragId !== null) setWf((w) => w && { stages: moveStageTo(w.stages, dragId, target) });
    endDrag();
  };
  const addStage = (tpl: (typeof STAGE_TEMPLATES)[number] | null, name?: string) => {
    if (!wf) return;
    const label = tpl?.label ?? name?.trim() ?? "Nueva fase";
    const stage: Stage = tpl
      ? { id: uniqueStageId(label, wf.stages.map((s) => s.id)), label, color: tpl.color, origin: tpl.origin, guide: structuredClone(tpl.guide) }
      : {
          id: uniqueStageId(label, wf.stages.map((s) => s.id)),
          label,
          color: STAGE_COLORS[wf.stages.length % STAGE_COLORS.length],
          guide: { title: label, principle: "", questions: [], checklist: [], agent: "" },
        };
    const after = tpl?.suggestedAfter ? wf.stages.findIndex((s) => s.id === tpl.suggestedAfter) : -1;
    const at = after >= 0 ? after + 1 : wf.stages.length;
    setWf({ stages: [...wf.stages.slice(0, at), stage, ...wf.stages.slice(at)] });
    setOpen(stage.id);
    setAdding(false);
  };
  const removeStage = (st: Stage) => {
    setWf((w) => w && { stages: w.stages.filter((s) => s.id !== st.id) });
    setDeleting(null);
  };
  const saveWorkflow = async () => {
    if (!wf) return;
    const empty = wf.stages.find((s) => !s.guide.checklist.length && !s.guide.principle.trim());
    if (empty) toast(`«${empty.label}» no tiene principio ni checklist: es solo una columna`, { description: "Puedes guardarla así, pero la guía es lo que la hace útil." });
    const res = await fetch("/api/workflow", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workflow: wf, moveTo }) });
    const r = await res.json();
    if (!res.ok) return toast.error(r.error);
    setWf(r);
    setSaved(JSON.stringify(r));
    setWorkflowCache(r);
    setMoveTo({});
    setProjects(await (await fetch("/api/projects", { cache: "no-store" })).json());
    loadSettings();
    toast.success("Flujo guardado");
  };

  if (!wf || !settings) return null;
  const map = settings.todoist.config.sectionMap;
  const usedTemplates = new Set(wf.stages.map((s) => s.origin));

  return (
    <div className="flex min-h-screen flex-col">
      <AppBar>
        <MainNav current="/ajustes" />
        <span className="ml-auto" />
      </AppBar>

      <main className="mx-auto w-full max-w-[900px] px-6 py-10">
        <p className="eyebrow">Tu sistema</p>
        <h1 className="mb-8 font-heading text-4xl font-extrabold tracking-tight">Ajustes</h1>

        {/* ── Flujo ── */}
        <Section
          icon={WorkflowIcon}
          eyebrow="Flujo de trabajo"
          title="Fases del tablero"
          description="Adapta las fases a cómo trabajas. Cada fase lleva su principio, sus preguntas y su checklist: es lo que la convierte en un sitio que ayuda, no en una columna más."
        >
          <ol className="space-y-2" onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setSlot(null)}>
            {wf.stages.map((st, i) => {
              const expanded = open === st.id;
              const showBefore = dragId && slot === i && dragId !== st.id && wf.stages[i - 1]?.id !== dragId;
              const showAfter = dragId && slot === i + 1 && i === wf.stages.length - 1 && dragId !== st.id;
              return (
                <li
                  key={st.id}
                  draggable={armed === st.id}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", st.id);
                    setDragId(st.id);
                  }}
                  onDragEnd={endDrag}
                  onDragOver={(e) => {
                    if (!dragId) return;
                    e.preventDefault();
                    const r = e.currentTarget.getBoundingClientRect();
                    setSlot(e.clientY < r.top + r.height / 2 ? i : i + 1);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (slot !== null) dropAt(slot);
                  }}
                  className={`relative rounded-[12px] border-2 border-ink bg-card shadow-hard-sm transition-opacity ${dragId === st.id ? "opacity-40" : ""}`}
                >
                  {showBefore ? <span aria-hidden className="absolute -top-[7px] right-2 left-2 h-1 rounded-full bg-acento" /> : null}
                  {showAfter ? <span aria-hidden className="absolute right-2 -bottom-[7px] left-2 h-1 rounded-full bg-acento" /> : null}
                  <div className="flex items-center gap-2 p-2.5">
                    <button
                      type="button"
                      aria-label={`Mover «${st.label}» (arrastra, o usa ↑ ↓)`}
                      title="Arrastra para cambiar el orden"
                      className="-ml-1 cursor-grab touch-none rounded text-muted-foreground select-none hover:text-foreground focus-visible:text-foreground active:cursor-grabbing"
                      onPointerDown={() => setArmed(st.id)}
                      onPointerUp={() => !dragId && setArmed(null)}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                          e.preventDefault();
                          move(i, e.key === "ArrowUp" ? -1 : 1);
                        }
                      }}
                    >
                      <GripVerticalIcon className="size-4" />
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={<button aria-label="Color de la fase" className="size-6 shrink-0 rounded-full border-2 border-ink/20" style={{ background: st.color }} />}
                      />
                      <DropdownMenuContent className="grid w-auto grid-cols-5 gap-1.5 p-2">
                        {STAGE_COLORS.map((c) => (
                          <DropdownMenuItem key={c} className="size-7 rounded-full p-0" style={{ background: c }} onClick={() => updateStage(st.id, { color: c })}>
                            {c === st.color ? <CheckIcon className="m-auto text-white" /> : null}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <Input
                      aria-label="Nombre de la fase"
                      className="h-8 max-w-64 font-heading text-base font-bold"
                      value={st.label}
                      onChange={(e) => updateStage(st.id, { label: e.target.value })}
                    />
                    <Badge variant="secondary">{counts[st.id] ?? 0} {(counts[st.id] ?? 0) === 1 ? "vídeo" : "vídeos"}</Badge>
                    <span className="text-xs text-muted-foreground max-sm:hidden">{st.guide.checklist.length} {st.guide.checklist.length === 1 ? "punto" : "puntos"} de checklist</span>
                    <span className="flex-1" />
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Borrar fase"
                      disabled={wf.stages.length === 1}
                      onClick={() => (counts[st.id] ? setDeleting(st) : removeStage(st))}
                    >
                      <Trash2Icon className="text-acento" />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setOpen(expanded ? null : st.id)}>
                      Guía {expanded ? <ChevronDownIcon data-icon="inline-end" /> : <ChevronRightIcon data-icon="inline-end" />}
                    </Button>
                  </div>
                  {expanded ? (
                    <div className="grid gap-4 border-t-2 border-dashed border-line p-4 md:grid-cols-2">
                      <div className="grid gap-1.5 md:col-span-2">
                        <Label>Principio</Label>
                        <Textarea
                          rows={2}
                          className="font-serif"
                          placeholder="La idea que guía esta fase, en una o dos frases."
                          value={st.guide.principle}
                          onChange={(e) => updateStage(st.id, { guide: { principle: e.target.value } })}
                        />
                      </div>
                      <div className="grid gap-1.5">
                        <Label>Preguntas guía (una por línea)</Label>
                        <Textarea rows={5} value={lines(st.guide.questions)} onChange={(e) => updateStage(st.id, { guide: { questions: e.target.value.split("\n") } })} onBlur={(e) => updateStage(st.id, { guide: { questions: unlines(e.target.value) } })} />
                      </div>
                      <div className="grid gap-1.5">
                        <Label>Checklist (una por línea)</Label>
                        <Textarea rows={5} value={lines(st.guide.checklist)} onChange={(e) => updateStage(st.id, { guide: { checklist: e.target.value.split("\n") } })} onBlur={(e) => updateStage(st.id, { guide: { checklist: unlines(e.target.value) } })} />
                      </div>
                      <div className="grid gap-1.5 md:col-span-2">
                        <Label>Instrucciones del agente guía (MCP)</Label>
                        <Textarea
                          rows={3}
                          className="text-sm"
                          placeholder="Qué hace el agente de esta fase y qué herramientas usa."
                          value={st.guide.agent}
                          onChange={(e) => updateStage(st.id, { guide: { agent: e.target.value } })}
                        />
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setAdding(true)}>
              <PlusIcon data-icon="inline-start" /> Añadir fase
            </Button>
            <Button variant="ghost" onClick={() => setResetting(true)}>
              <RotateCcwIcon data-icon="inline-start" /> Volver al método
            </Button>
            <span className="flex-1" />
            {dirty ? <span className="font-hand text-lg text-acento">cambios sin guardar</span> : null}
            <Button onClick={saveWorkflow} disabled={!dirty}>
              Guardar flujo
            </Button>
          </div>
        </Section>

        {/* ── Ritmo editorial ── */}
        <div id="ritmo" />
        <Section
          icon={CalendarClockIcon}
          eyebrow="Ritmo editorial"
          title="Cuándo publicas"
          description="Define el ritmo que quieres sostener. El calendario reparte huecos con él, planifica hacia atrás y te avisa si algo no llega. Si una semana no se puede, no se puede."
        >
          <RhythmEditor planning={settings.planning} onSave={(planning) => putSettings({ planning }, "Ritmo guardado")} />
        </Section>

        {/* ── Todoist ── */}
        <Section
          icon={ListTodoIcon}
          eyebrow="Acciones"
          title="Todoist"
          description="Cada vídeo se enlaza con su tarjeta del tablero de YouTube: al cambiar de fase la tarjeta cambia de sección, y sus tareas se ven, se crean y se cierran desde YTBoard (y al revés)."
        >
          <div className="grid gap-6">
            <div className="grid gap-2">
              <Label htmlFor="td-token">Token de API</Label>
              {settings.todoist.fromEnv ? (
                <p className="text-sm text-muted-foreground">Viene de la variable TODOIST_API_TOKEN.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="td-token"
                    type="password"
                    autoComplete="off"
                    className="max-w-80"
                    placeholder={settings.todoist.configured ? "•••••••• (conectado)" : "Pega tu token"}
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                  />
                  <Button
                    variant="outline"
                    disabled={!token.trim()}
                    onClick={async () => {
                      if (await putSettings({ todoistToken: token.trim() }, "Todoist conectado")) setToken("");
                    }}
                  >
                    Conectar
                  </Button>
                  {settings.todoist.configured ? (
                    <Button variant="ghost" onClick={() => putSettings({ todoistToken: null }, "Todoist desconectado")}>
                      Desconectar
                    </Button>
                  ) : null}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Todoist → Ajustes → Integraciones → Desarrollador. Se guarda en un archivo local solo legible por tu usuario; nunca vuelve al navegador.
              </p>
            </div>

            {settings.todoist.configured && tdProjects ? (
              <>
                <div className="grid gap-2">
                  <Label>Tablero de YouTube</Label>
                  <Select
                    items={Object.fromEntries(tdProjects.projects.map((p) => [p.id, p.name]))}
                    value={boardId ?? null}
                    onValueChange={(v) => {
                      const p = tdProjects.projects.find((x) => x.id === v);
                      if (p) putSettings({ todoist: { boardProjectId: p.id, boardProjectName: p.name, sectionMap: {} } });
                    }}
                  >
                    <SelectTrigger className="w-80">
                      <SelectValue placeholder="Elige el proyecto donde vive una tarjeta por vídeo" />
                    </SelectTrigger>
                    <SelectContent>
                      {[...tdProjects.projects]
                        .sort((a, b) => Number(tdProjects.suggested.includes(b.id)) - Number(tdProjects.suggested.includes(a.id)))
                        .map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                            {tdProjects.suggested.includes(p.id) ? <Badge variant="secondary">canal</Badge> : null}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>

                {boardId ? (
                  <div className="grid gap-2">
                    <div className="flex items-center gap-2">
                      <Label>Cada fase, en qué sección del tablero</Label>
                      <Button variant="link" size="xs" onClick={() => saveMap(autoMap(wf.stages, sections))}>
                        <SparklesIcon data-icon="inline-start" /> Proponer por nombre
                      </Button>
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {wf.stages.map((st) => (
                        <div key={st.id} className="flex items-center gap-2 rounded-[10px] border border-line bg-paper-2/50 px-3 py-1.5">
                          <span className="size-2.5 shrink-0 rounded-full" style={{ background: st.color }} />
                          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{st.label}</span>
                          <Select
                            items={{ [NONE]: "—", ...Object.fromEntries(sections.map((s) => [s.id, s.name])) }}
                            value={map[st.id] ?? NONE}
                            onValueChange={(v) => {
                              const next = { ...map };
                              if (!v || v === NONE) delete next[st.id];
                              else next[st.id] = v;
                              saveMap(next);
                            }}
                          >
                            <SelectTrigger size="sm" className="w-40">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE}>— sin mover —</SelectItem>
                              {sections.map((s) => (
                                <SelectItem key={s.id} value={s.id}>
                                  {s.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Varias fases pueden ir a la misma sección (las de guion, a PREPARACIÓN). Si mueves la tarjeta en Todoist, el vídeo pasa a la primera fase de esa sección.
                    </p>
                  </div>
                ) : null}

                {boardId ? (
                  <div className="grid gap-3">
                    <div className="flex items-center gap-2">
                      <Label>Vídeos que ya tienes en Todoist</Label>
                      <Button variant="outline" size="sm" onClick={loadCards}>
                        <DownloadIcon data-icon="inline-start" /> Ver tarjetas del tablero
                      </Button>
                    </div>
                    {cards ? (
                      <div className="rounded-[12px] border-2 border-ink bg-card p-3">
                        <ul className="max-h-72 space-y-1.5 overflow-y-auto">
                          {cards.map((c) => (
                            <li key={c.id} className="flex items-center gap-2.5 text-sm">
                              <Checkbox
                                disabled={c.linked}
                                checked={c.linked || pick.has(c.id)}
                                onCheckedChange={(v) =>
                                  setPick((s) => {
                                    const n = new Set(s);
                                    if (v) n.add(c.id);
                                    else n.delete(c.id);
                                    return n;
                                  })
                                }
                              />
                              <span className={`min-w-0 flex-1 truncate ${c.linked ? "text-muted-foreground" : ""}`}>{c.content}</span>
                              {c.sectionName ? <Badge variant="secondary">{c.sectionName}</Badge> : null}
                              {c.subproject ? <Badge variant="outline">subproyecto</Badge> : c.subtasks ? <Badge variant="outline">{c.subtasks} subtareas</Badge> : null}
                              {c.linked ? <span className="text-xs text-muted-foreground">ya vinculada</span> : null}
                            </li>
                          ))}
                          {!cards.length ? <li className="text-sm text-muted-foreground">El tablero no tiene tarjetas.</li> : null}
                        </ul>
                        <div className="mt-3 flex justify-end">
                          <Button disabled={!pick.size} onClick={importCards}>
                            Importar {pick.size} {pick.size === 1 ? "vídeo" : "vídeos"}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </Section>

        {/* ── Obsidian ── */}
        <Section
          icon={BookOpenIcon}
          eyebrow="Conocimiento"
          title="Obsidian"
          description="Las notas y la investigación viven en tu vault. YTBoard solo las lee: las buscas, las asocias a un vídeo y las abres en Obsidian."
        >
          <div className="grid gap-2">
            <Label htmlFor="vault">Carpeta del vault</Label>
            <div className="flex flex-wrap gap-2">
              <Input id="vault" className="max-w-xl font-mono text-sm" value={vault} onChange={(e) => setVault(e.target.value)} placeholder="/home/…/Obsidian/MiVault" />
              <Button variant="outline" onClick={() => putSettings({ obsidianVault: vault }, "Vault guardado")}>
                Guardar
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              {settings.obsidian.vault ? (
                <>
                  Vault «{settings.obsidian.name}»: {settings.obsidian.notes.toLocaleString("es-ES")} notas.
                </>
              ) : (
                "No se encuentra el vault en esa carpeta."
              )}
            </p>
          </div>
        </Section>
      </main>

      {/* Añadir fase */}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <p className="eyebrow">Nueva fase</p>
            <DialogTitle>Añadir una fase al flujo</DialogTitle>
            <DialogDescription>Las sugeridas traen su guía ya escrita: principio, preguntas y checklist.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            {STAGE_TEMPLATES.map((t) => {
              const used = usedTemplates.has(t.origin);
              return (
                <button
                  key={t.label}
                  disabled={used}
                  onClick={() => addStage(t)}
                  className="flex items-start gap-3 rounded-[10px] border-2 border-ink bg-card p-3 text-left shadow-hard-sm transition-transform hover:-translate-y-px disabled:opacity-40 disabled:shadow-none"
                >
                  <span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: t.color }} />
                  <span>
                    <span className="block font-heading font-bold">{t.label}</span>
                    <span className="block text-sm text-muted-foreground">{used ? "Ya está en tu flujo" : t.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const name = new FormData(e.currentTarget).get("name") as string;
              if (name?.trim()) addStage(null, name);
            }}
          >
            <Label htmlFor="blank">O una fase en blanco</Label>
            <div className="flex gap-2">
              <Input id="blank" name="name" placeholder="Nombre de la fase" />
              <Button type="submit" variant="outline">
                Añadir
              </Button>
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdding(false)}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Borrar fase con vídeos */}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <p className="eyebrow">Borrar fase</p>
            <DialogTitle>¿Adónde van sus {deleting ? counts[deleting.id] : 0} vídeos?</DialogTitle>
            <DialogDescription>«{deleting?.label}» tiene vídeos. Elige a qué fase pasan al guardar el flujo.</DialogDescription>
          </DialogHeader>
          {deleting ? (
            <Select
              items={Object.fromEntries(wf.stages.filter((s) => s.id !== deleting.id).map((s) => [s.id, s.label]))}
              value={moveTo[deleting.id] ?? wf.stages.find((s) => s.id !== deleting.id)!.id}
              onValueChange={(v) => v && setMoveTo((m) => ({ ...m, [deleting.id]: v }))}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {wf.stages
                  .filter((s) => s.id !== deleting.id)
                  .map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.label}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() => {
                if (!deleting) return;
                setMoveTo((m) => ({ ...m, [deleting.id]: m[deleting.id] ?? wf.stages.find((s) => s.id !== deleting.id)!.id }));
                removeStage(deleting);
              }}
            >
              Quitar fase
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={resetting}
        onOpenChange={setResetting}
        title="¿Volver al método de Belmont?"
        description="Se sustituyen tus fases por las del método original. Los vídeos de fases que desaparezcan pasan a la primera. Nada se guarda hasta que pulses «Guardar flujo»."
        confirmLabel="Volver al método"
        onConfirm={() => setWf(defaultWorkflow())}
      />
    </div>
  );
}

function RhythmEditor({ planning, onSave }: { planning: Planning; onSave: (p: Planning) => void }) {
  const [p, setP] = useState(planning);
  const dirty = JSON.stringify(p) !== JSON.stringify(planning);
  const num = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number(v) || lo));
  return (
    <div className="grid gap-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="perweek">Vídeos por semana</Label>
          <Input id="perweek" type="number" min={1} max={7} className="w-24" value={p.perWeek} onChange={(e) => setP({ ...p, perWeek: num(e.target.value, 1, 7) })} />
        </div>
        <div className="grid gap-1.5">
          <Label>Día de publicación</Label>
          <Select
            items={Object.fromEntries(WEEKDAYS.map((d, i) => [String(i + 1), d]))}
            value={String(p.weekday)}
            onValueChange={(v) => v && setP({ ...p, weekday: Number(v) })}
          >
            <SelectTrigger className="w-44 capitalize">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WEEKDAYS.map((d, i) => (
                <SelectItem key={d} value={String(i + 1)} className="capitalize">
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-2">
        <Label>Patrón de vídeos (se repite)</Label>
        <p className="-mt-1 text-xs text-muted-foreground">
          Pulsa un hueco para cambiar su tipo. Por ejemplo, un ensayo al mes con ligeros entre medias: Ensayo → Ligero → Ligero → Ligero.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {p.pattern.map((k, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setP({ ...p, pattern: p.pattern.map((x, j) => (j === i ? (x === "ensayo" ? "ligero" : "ensayo") : x)) })}
              className="rounded-full transition-transform hover:-translate-y-px"
              aria-label={`Hueco ${i + 1}: ${KIND_LABEL[k]} (pulsa para cambiar)`}
            >
              <KindBadge kind={k} className="h-7 px-3 text-sm" />
            </button>
          ))}
          <Button variant="ghost" size="sm" onClick={() => setP({ ...p, pattern: [...p.pattern, "ligero"] })} disabled={p.pattern.length >= 12}>
            <PlusIcon data-icon="inline-start" /> Hueco
          </Button>
          {p.pattern.length > 1 ? (
            <Button variant="ghost" size="sm" onClick={() => setP({ ...p, pattern: p.pattern.slice(0, -1) })}>
              Quitar último
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {(["ensayo", "ligero"] as VideoKind[]).map((k) => (
          <div key={k} className="grid gap-1.5">
            <Label htmlFor={`wip-${k}`}>Máximo de {KIND_LABEL[k].toLowerCase()}s en curso</Label>
            <Input id={`wip-${k}`} type="number" min={0} max={9} className="w-24" value={p.wip[k]} onChange={(e) => setP({ ...p, wip: { ...p.wip, [k]: num(e.target.value, 0, 9) } })} />
          </div>
        ))}
        <div className="grid gap-1.5">
          <Label htmlFor="buffer">Recámara deseada</Label>
          <Input id="buffer" type="number" min={0} max={12} className="w-24" value={p.bufferTarget} onChange={(e) => setP({ ...p, bufferTarget: num(e.target.value, 0, 12) })} />
        </div>
      </div>
      <div className="flex justify-end">
        <Button disabled={!dirty} onClick={() => onSave(p)}>
          Guardar ritmo
        </Button>
      </div>
    </div>
  );
}
