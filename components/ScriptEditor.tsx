"use client";

import { ArrowDownIcon, ArrowUpIcon, ClapperboardIcon, MusicIcon, PackageIcon, PlusIcon, SparklesIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SCENE_KINDS, type SceneKind } from "@/lib/method";
import type { Scene, Script } from "@/lib/types";

type Props = { script: Script; onChange: (s: Partial<Script>) => void };

function Section({
  n,
  title,
  hint,
  color,
  children,
}: {
  n: string;
  title: string;
  hint: string;
  color: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-14">
      <p className="eyebrow" style={{ color }}>
        Fase {n}
      </p>
      <h2 className="font-heading text-3xl font-bold tracking-tight">{title}</h2>
      <p className="mt-1 mb-5 max-w-[60ch] font-serif text-[1.05rem] text-ink-soft italic">{hint}</p>
      {children}
    </section>
  );
}

const kindItems = Object.fromEntries(SCENE_KINDS.map((k) => [k.id, k.label]));

export default function ScriptEditor({ script, onChange }: Props) {
  const setScenes = (scenes: Scene[]) => onChange({ scenes });
  const updateScene = (id: string, patch: Partial<Scene>) =>
    setScenes(script.scenes.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= script.scenes.length) return;
    const next = [...script.scenes];
    [next[i], next[j]] = [next[j], next[i]];
    setScenes(next);
  };
  const addScene = (kind: SceneKind) =>
    setScenes([
      ...script.scenes,
      { id: crypto.randomUUID().slice(0, 8), kind, shot: "", dialogue: "", effect: "", music: "", resources: "" },
    ]);

  const resources = script.scenes.map((s) => s.resources.trim()).filter(Boolean);
  const field = "h-7 border-0 border-b border-dashed border-line bg-transparent px-0 shadow-none rounded-none focus-visible:ring-0 focus-visible:border-ink";

  return (
    <div className="mx-auto max-w-[760px] px-6 py-10">
      <Section
        n="1"
        title="Guion narrativo"
        color="#c27c0e"
        hint="Primero la historia, luego la técnica. Escríbela tal cual te viene, sin pensar en cómo se editará."
      >
        <Textarea
          aria-label="Guion narrativo"
          className="min-h-72 rounded-[14px] border-2 border-ink p-5 font-serif text-[1.15rem] leading-[1.75] shadow-hard-lg"
          value={script.narrative}
          placeholder="Érase una vez…"
          onChange={(e) => onChange({ narrative: e.target.value })}
        />
      </Section>

      <Section
        n="2"
        title="Guion técnico"
        color="#3b6fb6"
        hint="Encima de cada diálogo, el plano; debajo, el efecto. Antes de grabar sabes qué pasa en cada segundo."
      >
        <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {SCENE_KINDS.map((k) => (
            <span key={k.id} className="flex items-center gap-1.5">
              <span className="size-3 rounded-sm border border-ink/20" style={{ background: k.color }} /> {k.label}
            </span>
          ))}
        </div>
        <ol className="space-y-4">
          {script.scenes.map((s, i) => {
            const kind = SCENE_KINDS.find((k) => k.id === s.kind) ?? SCENE_KINDS[0];
            return (
              <li
                key={s.id}
                className="rounded-[12px] border-2 border-ink border-l-[6px] bg-card p-4 shadow-hard"
                style={{ borderLeftColor: kind.color }}
              >
                <div className="mb-2 flex items-center gap-2">
                  <span className="font-heading text-lg font-bold">#{i + 1}</span>
                  <Select items={kindItems} value={s.kind} onValueChange={(v) => v && updateScene(s.id, { kind: v as SceneKind })}>
                    <SelectTrigger size="sm" aria-label="Tipo de escena">
                      <span className="size-2 shrink-0 rounded-full" style={{ background: kind.color }} />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SCENE_KINDS.map((k) => (
                        <SelectItem key={k.id} value={k.id}>
                          <span className="size-2 rounded-full" style={{ background: k.color }} />
                          {k.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span className="flex-1" />
                  <Button variant="ghost" size="icon-xs" aria-label="Subir escena" onClick={() => move(i, -1)} disabled={i === 0}>
                    <ArrowUpIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Bajar escena"
                    onClick={() => move(i, 1)}
                    disabled={i === script.scenes.length - 1}
                  >
                    <ArrowDownIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Borrar escena"
                    className="hover:text-acento"
                    onClick={() => setScenes(script.scenes.filter((x) => x.id !== s.id))}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
                <label className="flex items-center gap-2 text-muted-foreground">
                  <ClapperboardIcon className="size-3.5 shrink-0" />
                  <Input
                    className={`${field} text-sm italic`}
                    placeholder="Plano: general contrapicado, tumbado en el sofá"
                    value={s.shot}
                    onChange={(e) => updateScene(s.id, { shot: e.target.value })}
                  />
                </label>
                <Textarea
                  aria-label="Diálogo"
                  className="my-2 min-h-16 border-0 bg-transparent px-0 font-serif text-[1.08rem] leading-relaxed shadow-none focus-visible:ring-0"
                  placeholder="Diálogo"
                  value={s.dialogue}
                  onChange={(e) => updateScene(s.id, { dialogue: e.target.value })}
                />
                <div className="grid gap-x-4 gap-y-1 text-muted-foreground sm:grid-cols-3">
                  {(
                    [
                      ["effect", SparklesIcon, "Efecto / transición"],
                      ["music", MusicIcon, "Música"],
                      ["resources", PackageIcon, "Recursos a grabar"],
                    ] as const
                  ).map(([key, Icon, ph]) => (
                    <label key={key} className="flex items-center gap-2">
                      <Icon className="size-3.5 shrink-0" />
                      <Input
                        className={`${field} text-xs`}
                        placeholder={ph}
                        value={s[key]}
                        onChange={(e) => updateScene(s.id, { [key]: e.target.value })}
                      />
                    </label>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
        {!script.scenes.length ? (
          <p className="rounded-[12px] border-2 border-dashed border-line p-6 text-center text-sm text-muted-foreground">
            <span className="block text-acento">♦ ♦ ♦</span>
            Sin escenas todavía. Empieza por la primera frase del guion narrativo.
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          {SCENE_KINDS.map((k) => (
            <Button key={k.id} variant="outline" size="sm" onClick={() => addScene(k.id)}>
              <PlusIcon data-icon="inline-start" />
              <span className="size-2 rounded-full" style={{ background: k.color }} />
              {k.label}
            </Button>
          ))}
        </div>
        {resources.length ? (
          <div className="naipe mt-6 p-5">
            <p className="eyebrow">Lista de recursos a grabar</p>
            <ul className="mt-2 list-disc pl-5 font-serif text-ink-soft marker:text-acento">
              {resources.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </Section>

      <Section
        n="3"
        title="Imaginario visual"
        color="#7c5cbf"
        hint="Storyboard, frames de referencia o un vídeo cutre con el móvil. Vive en el Lienzo, dentro del marco «Imaginario visual»."
      >
        <p className="text-sm text-muted-foreground">
          Usa «Referencia YT» y las notas del lienzo para reunir las referencias visuales.
        </p>
      </Section>

      <Section n="4" title="Factores de retención" color="#d8344d" hint="Revisión final antes de grabar: ¿qué puede funcionar aquí y qué no?">
        <div className="grid gap-5">
          {(
            [
              ["hook", "Hook", "¿Qué pregunta abren los primeros segundos que solo se resuelve viendo el vídeo entero?"],
              ["need", "Necesidad", "¿Por qué alguien necesita ver esto ahora? ¿Qué problema resuelve o qué curiosidad genera?"],
              ["cta", "CTA", "¿Qué quieres que haga al terminar? ¿Va al final o en medio?"],
              ["brandMoments", "Marca personal", "El momento que técnicamente sobra pero hace que la gente sienta que te conoce."],
            ] as const
          ).map(([key, label, ph]) => (
            <div key={key} className="grid gap-1.5">
              <Label htmlFor={`f-${key}`} className="font-heading text-base font-bold">
                {label}
              </Label>
              <Textarea
                id={`f-${key}`}
                rows={2}
                className="font-serif text-base"
                placeholder={ph}
                value={script[key]}
                onChange={(e) => onChange({ [key]: e.target.value })}
              />
            </div>
          ))}
        </div>
      </Section>

      <Section
        n="+"
        title="Guion de montaje"
        color="#2f9466"
        hint="Opcional. Ordena el rodaje por días, momentos y horas; solo merece la pena en producciones grandes."
      >
        <Textarea
          aria-label="Guion de montaje"
          className="min-h-28 font-mono text-sm"
          placeholder={"Día 1, casa: escenas 1, 4 y 7\nDía 2, parque: escenas 2 y 3"}
          value={script.montage}
          onChange={(e) => onChange({ montage: e.target.value })}
        />
      </Section>
    </div>
  );
}
