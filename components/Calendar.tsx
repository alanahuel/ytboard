"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarPlusIcon, GripVerticalIcon, LoaderIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { AppBar } from "@/components/app/AppBar";
import { MainNav } from "@/components/app/MainNav";
import { KindBadge, StatusBadge } from "@/components/app/plan-ui";
import { Button } from "@/components/ui/button";
import { usePlan } from "@/hooks/use-plan";
import { KIND_LABEL, WEEKDAYS, addDays, calendar, fmtDay, fmtDays, today, ymd, type Slot, type VideoPlan } from "@/lib/planning";
import type { Workflow } from "@/lib/workflow";

function weekNumber(monday: Date) {
  const thursday = addDays(monday, 3);
  const jan4 = new Date(thursday.getFullYear(), 0, 4);
  return 1 + Math.round(((thursday.getTime() - jan4.getTime()) / 86_400_000 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
}
const range = (monday: Date) =>
  `${monday.getDate()} ${monday.toLocaleDateString("es-ES", { month: "short" })} – ${addDays(monday, 6).getDate()} ${addDays(monday, 6).toLocaleDateString("es-ES", { month: "short" })}`;

function StageChip({ wf, id }: { wf: Workflow; id?: string }) {
  const s = wf.stages.find((x) => x.id === id);
  if (!s) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap text-ink-soft">
      <span className="size-2 rounded-full" style={{ background: s.color }} /> {s.label}
    </span>
  );
}

export default function Calendar() {
  const { plan, reload } = usePlan();
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const schedule = async (id: string, date: string | null) => {
    setSaving(true);
    const res = await fetch(`/api/projects/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ publishDate: date }) });
    const r = await res.json();
    setSaving(false);
    if (!res.ok) return toast.error(r.error ?? "No se pudo programar");
    if (r.todoistWarning) toast.error(`Todoist: ${r.todoistWarning}`);
    toast(date ? `«${r.title}» programado para el ${fmtDay(new Date(`${date}T12:00`))}` : `«${r.title}» sin fecha`);
    reload();
  };

  if (!plan)
    return (
      <div className="grid h-screen place-items-center text-muted-foreground">
        <LoaderIcon className="animate-spin" />
      </div>
    );

  const { planning, workflow: wf, plans, stats } = plan;
  const weeks = calendar(plans, planning, 2, 10);
  const unscheduled = plans
    .filter((p) => p.status === "sin-fecha" || p.status === "idea")
    .sort((a, b) => (a.role === b.role ? (a.eta?.getTime() ?? 0) - (b.eta?.getTime() ?? 0) : a.role === "work" ? -1 : 1));
  const nextSlot = weeks.flatMap((w) => w.slots).find((s) => s.date >= today());

  const dropProps = (key: string, date: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragging) return;
      e.preventDefault();
      setOver(key);
    },
    onDragLeave: () => setOver((o) => (o === key ? null : o)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      if (dragging) schedule(dragging, date);
      setDragging(null);
      setOver(null);
    },
  });
  const dragProps = (id: string) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", id);
      setDragging(id);
    },
    onDragEnd: () => {
      setDragging(null);
      setOver(null);
    },
  });

  return (
    <div className="flex h-screen flex-col">
      <AppBar>
        <MainNav current="/calendario" />
        <span className="ml-auto">{saving ? <LoaderIcon className="size-4 animate-spin text-muted-foreground" /> : null}</span>
      </AppBar>

      <div className="flex min-h-0 flex-1">
        <main className="min-w-0 flex-1 overflow-y-auto px-6 py-8">
          <div className="mx-auto max-w-[1000px]">
            <p className="eyebrow">Calendario editorial</p>
            <h1 className="font-heading text-3xl font-extrabold tracking-tight">
              {planning.perWeek === 1 ? "Un vídeo a la semana" : `${planning.perWeek} vídeos a la semana`}, y si una no se puede, no pasa nada.
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Publicas los {WEEKDAYS[planning.weekday - 1]} · patrón {planning.pattern.map((k) => KIND_LABEL[k]).join(" → ")} · en curso como mucho{" "}
              {planning.wip.ensayo} ensayo + {planning.wip.ligero} ligero ·{" "}
              <Link href="/ajustes#ritmo" className="text-acento underline-offset-2 hover:underline">
                cambiar ritmo
              </Link>
            </p>

            {/* Resumen */}
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <Tile label="Próximo hueco" value={nextSlot ? fmtDay(nextSlot.date) : "—"}>
                {nextSlot?.video ? (
                  <span className="flex items-center gap-2">
                    <span className="truncate">{nextSlot.video.video.title}</span>
                    <StatusBadge status={nextSlot.video.status} />
                  </span>
                ) : nextSlot?.suggestion ? (
                  `Vacío · sugerido «${nextSlot.suggestion.video.title}»`
                ) : (
                  "Vacío"
                )}
              </Tile>
              <Tile label="En curso" value={`${stats.inProgress.ensayo + stats.inProgress.ligero}`}>
                <span className={stats.inProgress.ensayo > planning.wip.ensayo ? "text-acento" : ""}>
                  {stats.inProgress.ensayo}/{planning.wip.ensayo} ensayos
                </span>{" "}
                ·{" "}
                <span className={stats.inProgress.ligero > planning.wip.ligero ? "text-acento" : ""}>
                  {stats.inProgress.ligero}/{planning.wip.ligero} ligeros
                </span>
              </Tile>
              <Tile label="Recámara" value={`${stats.buffer}/${planning.bufferTarget}`}>
                Casi listos, esperando a salir
              </Tile>
            </div>

            {/* Semanas */}
            <ol className="mt-8 space-y-3">
              {weeks.map((w) => (
                <li
                  key={w.monday.toISOString()}
                  className={`grid gap-3 rounded-[14px] border-2 p-3 md:grid-cols-[150px_1fr] ${
                    w.current ? "border-ink bg-card shadow-hard" : w.past ? "border-line bg-paper-2/30 opacity-75" : "border-line bg-card/60"
                  }`}
                >
                  <div>
                    <p className="font-heading text-lg leading-tight font-bold">Semana {weekNumber(w.monday)}</p>
                    <p className="text-xs text-muted-foreground">{range(w.monday)}</p>
                    {w.current ? <p className="eyebrow mt-1">esta semana</p> : null}
                  </div>
                  <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(planning.perWeek, 3)}, minmax(0, 1fr))` }}>
                    {w.slots.map((s) => (
                      <SlotCard
                        key={s.date.toISOString()}
                        slot={s}
                        past={w.past}
                        wf={wf}
                        over={over === ymd(s.date)}
                        drop={dropProps(ymd(s.date), ymd(s.date))}
                        drag={dragProps}
                        onSchedule={schedule}
                      />
                    ))}
                    {[...w.extra, ...w.published].map((p) => (
                      <div key={p.video.id} className="rounded-[10px] border border-line bg-card p-2.5 text-sm" {...(p.status === "publicado" ? {} : dragProps(p.video.id))}>
                        <p className="eyebrow !text-[0.6rem] text-muted-foreground">{p.status === "publicado" ? "Publicado" : "Además esta semana"}</p>
                        <Link href={`/p/${p.video.id}`} className="font-heading font-bold hover:text-acento">
                          {p.video.title}
                        </Link>
                      </div>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </main>

        {/* Sin fecha */}
        <aside
          className={`flex w-80 shrink-0 flex-col border-l-2 border-ink transition-colors max-lg:hidden ${over === "none" ? "bg-acento-soft/40" : "bg-background/80"}`}
          {...dropProps("none", null)}
        >
          <div className="p-5">
            <p className="eyebrow">Sin fecha</p>
            <h2 className="font-hand text-2xl leading-tight font-bold">Arrástralos a una semana</h2>
            <p className="mt-1 text-xs text-muted-foreground">«Listo hacia» se calcula con tus tiempos medidos por fase (o estimados, si aún no hay datos).</p>
          </div>
          <ul className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-5 pb-5">
            {unscheduled.map((p) => (
              <li key={p.video.id} {...dragProps(p.video.id)} className="cursor-grab rounded-[12px] border-2 border-ink bg-card p-3 shadow-hard-sm active:cursor-grabbing">
                <div className="flex items-start gap-1.5">
                  <GripVerticalIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <Link href={`/p/${p.video.id}`} className="font-heading leading-snug font-bold hover:text-acento">
                    {p.video.title}
                  </Link>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <KindBadge kind={p.video.kind} />
                  <StageChip wf={wf} id={p.video.stage} />
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {p.role === "idea" ? "Si empiezas hoy, listo hacia " : "Listo hacia "}
                  <strong className="text-foreground">{p.eta ? fmtDay(p.eta) : "—"}</strong> · quedan {fmtDays(p.remaining)}
                </p>
              </li>
            ))}
            {!unscheduled.length ? <li className="text-sm text-muted-foreground">Todo lo que está en marcha ya tiene fecha.</li> : null}
          </ul>
        </aside>
      </div>
    </div>
  );
}

function Tile({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[12px] border-2 border-ink bg-card p-4 shadow-hard-sm">
      <p className="eyebrow !text-muted-foreground">{label}</p>
      <p className="font-heading text-2xl font-bold">{value}</p>
      <div className="mt-0.5 min-w-0 text-sm text-ink-soft">{children}</div>
    </div>
  );
}

type DropProps = Pick<React.HTMLAttributes<HTMLElement>, "onDragOver" | "onDragLeave" | "onDrop">;

function SlotCard({
  slot,
  past,
  wf,
  over,
  drop,
  drag,
  onSchedule,
}: {
  slot: Slot;
  past: boolean;
  wf: Workflow;
  over: boolean;
  drop: DropProps;
  drag: (id: string) => React.HTMLAttributes<HTMLElement> & { draggable: boolean };
  onSchedule: (id: string, date: string | null) => void;
}) {
  const p: VideoPlan | undefined = slot.video;
  const removable = !!p && p.status !== "publicado";
  const header = (
    <div className={`mb-1.5 flex items-center gap-2 ${removable ? "pr-6" : ""}`}>
      <span className="text-xs font-semibold text-ink-soft capitalize">{fmtDay(slot.date)}</span>
      <span className="ml-auto rounded-full border border-dashed border-line px-2 text-[11px] text-muted-foreground" title="Lo que toca según tu patrón">
        toca {KIND_LABEL[slot.kind].toLowerCase()}
      </span>
    </div>
  );
  if (p) {
    const behind = p.expectedStage && p.expectedStage !== p.video.stage && p.status !== "publicado";
    return (
      <div {...drop} {...(p.status === "publicado" ? {} : drag(p.video.id))} className={`group relative rounded-[12px] border-2 border-ink bg-card p-3 shadow-hard-sm ${over ? "ring-2 ring-acento" : ""}`}>
        {header}
        <Link href={`/p/${p.video.id}`} className="block pr-5 font-heading leading-snug font-bold hover:text-acento">
          {p.video.title}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <KindBadge kind={p.video.kind} />
          {p.status !== "publicado" ? <StageChip wf={wf} id={p.video.stage} /> : null}
          <StatusBadge status={p.status} />
        </div>
        {p.video.kind !== slot.kind && p.status !== "publicado" ? <p className="mt-1 text-[11px] text-muted-foreground">El patrón pedía un {KIND_LABEL[slot.kind].toLowerCase()}: vale, solo para que lo sepas.</p> : null}
        {behind ? (
          <p className="mt-1.5 text-xs text-ink-soft">
            Debería estar en <StageChip wf={wf} id={p.expectedStage} />
          </p>
        ) : null}
        {p.startBy ? <p className="mt-1.5 text-xs text-ink-soft">Empiézalo antes del {fmtDay(p.startBy)}</p> : null}
        {p.status !== "publicado" ? (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Quitar fecha"
            className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            onClick={() => onSchedule(p.video.id, null)}
          >
            <XIcon />
          </Button>
        ) : null}
      </div>
    );
  }
  return (
    <div {...drop} className={`rounded-[12px] border-2 border-dashed p-3 transition-colors ${over ? "border-acento bg-acento-soft/40" : "border-line"}`}>
      {header}
      {past ? (
        <p className="text-sm text-muted-foreground">Sin publicar. No pasa nada.</p>
      ) : slot.suggestion ? (
        <div className="text-sm">
          <p className="text-muted-foreground">Hueco libre. Llegaría a tiempo:</p>
          <p className="mt-0.5 font-heading font-bold">{slot.suggestion.video.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <KindBadge kind={slot.suggestion.video.kind} />
            <span className="text-xs text-muted-foreground">listo hacia {slot.suggestion.eta ? fmtDay(slot.suggestion.eta) : "—"}</span>
          </div>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => onSchedule(slot.suggestion!.video.id, ymd(slot.date))}>
            <CalendarPlusIcon data-icon="inline-start" /> Programar aquí
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Hueco libre. Arrastra aquí un vídeo.</p>
      )}
    </div>
  );
}
