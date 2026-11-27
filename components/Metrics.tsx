"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangleIcon, BotIcon, CheckCircle2Icon, InfoIcon, LightbulbIcon, ListTodoIcon, LoaderIcon } from "lucide-react";
import { toast } from "sonner";
import { AppBar } from "@/components/app/AppBar";
import { MainNav } from "@/components/app/MainNav";
import { KindBadge, StatusBadge } from "@/components/app/plan-ui";
import { Button } from "@/components/ui/button";
import { usePlan } from "@/hooks/use-plan";
import { daysBetween, fmtDay, fmtDays, roles, type Insight, type VideoKind } from "@/lib/planning";

const INSIGHT_ICON: Record<Insight["level"], { icon: React.ElementType; cls: string; label: string }> = {
  bien: { icon: CheckCircle2Icon, cls: "text-ok", label: "Bien" },
  info: { icon: LightbulbIcon, cls: "text-ink-soft", label: "Idea" },
  aviso: { icon: InfoIcon, cls: "text-[#a86b00] dark:text-[#f0b54a]", label: "Ojo" },
  alerta: { icon: AlertTriangleIcon, cls: "text-acento", label: "Alerta" },
};

export default function Metrics() {
  const { plan } = usePlan();
  const [hover, setHover] = useState<number | null>(null);

  if (!plan)
    return (
      <div className="grid h-screen place-items-center text-muted-foreground">
        <LoaderIcon className="animate-spin" />
      </div>
    );
  const { stats, planning, workflow: wf, plans, videos } = plan;
  const r = roles(wf);
  const maxWeek = Math.max(planning.perWeek, ...stats.weekly.map((w) => w.count), 1);
  const pct = stats.weeksCounted ? Math.round((stats.weeksMet / stats.weeksCounted) * 100) : null;

  const weeklyReview = async () => {
    const res = await fetch("/api/todoist/weekly-review", { method: "POST" });
    const r = await res.json();
    if (!res.ok) return toast.error(r.error);
    toast.success(`Revisión semanal creada en Todoist (cada ${r.day})`);
  };

  return (
    <div className="flex min-h-screen flex-col">
      <AppBar>
        <MainNav current="/metricas" />
        <span className="ml-auto" />
      </AppBar>
      <main className="mx-auto w-full max-w-[1000px] px-6 py-8">
        <p className="eyebrow">Métricas</p>
        <h1 className="font-heading text-3xl font-extrabold tracking-tight">Cuánto te lleva cada vídeo, sin apuntar nada.</h1>
        <p className="mt-1 max-w-[70ch] text-sm text-muted-foreground">
          Se mide solo: cada cambio de fase queda registrado con su fecha, y las ediciones en YTBoard cuentan como trabajo. Son días de calendario (incluyen esperas), que es lo que importa para planificar.
        </p>

        {/* Cifras clave */}
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label="Publicados" value={String(stats.publishedCount)} note="desde que usas YTBoard" />
          <Kpi label="Semanas cumplidas" value={pct === null ? "—" : `${pct} %`} note={stats.weeksCounted ? `${stats.weeksMet} de ${stats.weeksCounted} semanas` : "tras las primeras publicaciones"} />
          <Kpi
            label="De empezar a publicar"
            value={isFinite(stats.leadTime.ensayo.avg) ? fmtDays(stats.leadTime.ensayo.avg) : "—"}
            note={`ensayos · ligeros: ${isFinite(stats.leadTime.ligero.avg) ? fmtDays(stats.leadTime.ligero.avg) : "—"}`}
          />
          <Kpi label="Trabajo en YTBoard" value={`${Math.round(stats.activeHours.ensayo + stats.activeHours.ligero)} h`} note="guionizar, pizarra, investigación (aprox.)" />
        </div>

        {/* Consejos */}
        <section className="mt-10">
          <div className="mb-3 flex flex-wrap items-end gap-2">
            <h2 className="mr-auto font-heading text-2xl font-bold tracking-tight">Consejos de esta semana</h2>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText("/mcp__ytboard__revision-semanal");
                toast("Comando copiado: pégalo en Claude Code");
              }}
            >
              <BotIcon data-icon="inline-start" /> Revisión con Claude
            </Button>
            <Button variant="outline" size="sm" onClick={weeklyReview}>
              <ListTodoIcon data-icon="inline-start" /> Revisión semanal en Todoist
            </Button>
          </div>
          <ul className="grid gap-2.5 md:grid-cols-2">
            {stats.insights.map((i, k) => {
              const { icon: Icon, cls, label } = INSIGHT_ICON[i.level];
              return (
                <li key={k} className="rounded-[12px] border-2 border-ink bg-card p-4 shadow-hard-sm">
                  <p className={`mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${cls}`}>
                    <Icon className="size-4" /> {label}
                  </p>
                  <p className="font-heading leading-snug font-bold">{i.title}</p>
                  <p className="mt-1 font-serif text-sm text-ink-soft">{i.detail}</p>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Publicaciones por semana */}
        <section className="naipe mt-10 p-6">
          <p className="eyebrow">Ritmo</p>
          <h2 className="font-heading text-xl font-bold">Publicaciones por semana · últimas 12</h2>
          <p className="mb-4 text-xs text-muted-foreground">La línea discontinua es tu objetivo ({planning.perWeek} por semana).</p>
          <div className="relative h-40" onMouseLeave={() => setHover(null)}>
            <div
              className="pointer-events-none absolute right-0 left-0 border-t-2 border-dashed border-acento/60"
              style={{ bottom: `${(planning.perWeek / maxWeek) * 100}%` }}
              aria-hidden
            />
            <div className="flex h-full items-end gap-1.5">
              {stats.weekly.map((w, i) => (
                <div key={i} className="relative flex h-full flex-1 flex-col justify-end" onMouseEnter={() => setHover(i)}>
                  {w.count ? (
                    <div className={`rounded-t-[4px] ${hover === i ? "bg-ink" : "bg-ink-soft"}`} style={{ height: `${(w.count / maxWeek) * 100}%` }} />
                  ) : (
                    <div className="h-0.5 rounded bg-line" />
                  )}
                  {hover === i ? (
                    <div className="absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-paper">
                      Semana del {fmtDay(w.monday)}: {w.count} {w.count === 1 ? "vídeo" : "vídeos"}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
          <div className="mt-1.5 flex gap-1.5 text-[10px] text-muted-foreground">
            {stats.weekly.map((w, i) => (
              <span key={i} className="flex-1 text-center">
                {i % 2 === 1 ? w.monday.getDate() + "/" + (w.monday.getMonth() + 1) : ""}
              </span>
            ))}
          </div>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-muted-foreground">Ver como tabla</summary>
            <table className="mt-2 w-full text-left text-sm">
              <tbody>
                {stats.weekly.map((w, i) => (
                  <tr key={i} className="border-b border-line">
                    <td className="py-1">Semana del {fmtDay(w.monday)}</td>
                    <td className="py-1 text-right tabular-nums">{w.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>

        {/* Días por fase */}
        <section className="mt-10">
          <h2 className="font-heading text-2xl font-bold tracking-tight">Días por fase</h2>
          <p className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-6 rounded-[3px] bg-ink-soft" /> medido con tus vídeos
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-6 rounded-[3px] border-2 border-dashed border-ink-soft" /> estimado (aún sin datos)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-6 rounded-[3px] bg-acento" /> la fase más larga
            </span>
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            {(["ensayo", "ligero"] as VideoKind[]).map((k) => {
              const rows = stats.stageAvg[k];
              const max = Math.max(...rows.map((x) => x.est.days), 1);
              const top = [...rows].sort((a, b) => b.est.days - a.est.days)[0]?.stage.id;
              const total = rows.reduce((a, x) => a + x.est.days, 0);
              return (
                <div key={k} className="rounded-[14px] border-2 border-ink bg-card p-5 shadow-hard">
                  <div className="mb-3 flex items-center gap-2">
                    <KindBadge kind={k} />
                    <span className="ml-auto text-sm text-muted-foreground">≈ {fmtDays(total)} de trabajo</span>
                  </div>
                  <ul className="space-y-1.5">
                    {rows.map((x) => (
                      <li key={x.stage.id} className="grid grid-cols-[110px_1fr_74px] items-center gap-2 text-sm" title={`${x.stage.label}: ${fmtDays(x.est.days)} (${x.est.source}${x.est.samples ? `, ${x.est.samples} vídeos` : ""})`}>
                        <span className="truncate text-ink-soft">{x.stage.label}</span>
                        <span className="h-3">
                          <span
                            className={`block h-full rounded-r-[4px] ${
                              x.est.source === "medido" ? (x.stage.id === top ? "bg-acento" : "bg-ink-soft") : x.stage.id === top ? "border-2 border-dashed border-acento" : "border-2 border-dashed border-ink-soft/60"
                            }`}
                            style={{ width: `${Math.max(3, (x.est.days / max) * 100)}%` }}
                          />
                        </span>
                        <span className="text-right text-xs tabular-nums text-muted-foreground">{fmtDays(x.est.days)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>

        {/* Por vídeo */}
        <section className="mt-10 mb-12">
          <h2 className="mb-3 font-heading text-2xl font-bold tracking-tight">Por vídeo</h2>
          <div className="overflow-x-auto rounded-[14px] border-2 border-ink bg-card shadow-hard">
            <table className="w-full text-left text-sm">
              <thead className="border-b-2 border-ink bg-paper-2 text-xs tracking-wider text-muted-foreground uppercase">
                <tr>
                  <th className="px-4 py-2.5">Vídeo</th>
                  <th className="px-3 py-2.5">Tipo</th>
                  <th className="px-3 py-2.5">Estado</th>
                  <th className="px-3 py-2.5 text-right">En marcha</th>
                  <th className="px-3 py-2.5">Fase más larga</th>
                  <th className="px-3 py-2.5 text-right">En YTBoard</th>
                </tr>
              </thead>
              <tbody>
                {plans
                  .filter((p) => p.status !== "descartado")
                  .sort((a, b) => (b.video.publishedAt ?? b.video.publishDate ?? "").localeCompare(a.video.publishedAt ?? a.video.publishDate ?? ""))
                  .map((p) => {
                    const v = videos.find((x) => x.id === p.video.id)!;
                    const start = v.history.find((h) => r[h.stage] === "work");
                    const end = v.publishedAt ? new Date(v.publishedAt) : new Date();
                    const spans: Record<string, number> = {};
                    v.history.forEach((h, i) => {
                      const next = v.history[i + 1] ? new Date(v.history[i + 1].at) : r[h.stage] === "work" ? new Date() : null;
                      if (next) spans[h.stage] = (spans[h.stage] ?? 0) + daysBetween(new Date(h.at), next);
                    });
                    const longest = Object.entries(spans)
                      .filter(([s]) => r[s] === "work")
                      .sort((a, b) => b[1] - a[1])[0];
                    const hours = Object.values(v.activity).reduce((a, b) => a + b, 0) / 60;
                    return (
                      <tr key={p.video.id} className="border-b border-line last:border-0">
                        <td className="px-4 py-2.5">
                          <Link href={`/p/${p.video.id}`} className="font-semibold hover:text-acento">
                            {p.video.title}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5">
                          <KindBadge kind={p.video.kind} />
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge status={p.status} />
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{start ? fmtDays(daysBetween(new Date(start.at), end)) : "—"}</td>
                        <td className="px-3 py-2.5 text-ink-soft">
                          {longest ? `${wf.stages.find((s) => s.id === longest[0])?.label ?? longest[0]} · ${fmtDays(longest[1])}` : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{hours >= 0.1 ? `${Math.round(hours * 10) / 10} h`.replace(".", ",") : "—"}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            «En marcha»: desde que salió de Idea hasta publicarse (o hasta hoy). «En YTBoard»: sesiones de edición en la app; grabar y editar fuera no cuentan aquí, pero sí en los días por fase.
          </p>
        </section>
      </main>
    </div>
  );
}

function Kpi({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-[12px] border-2 border-ink bg-card p-4 shadow-hard-sm">
      <p className="eyebrow !text-muted-foreground">{label}</p>
      <p className="font-heading text-3xl font-extrabold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{note}</p>
    </div>
  );
}
