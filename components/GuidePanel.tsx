"use client";

import { BotIcon, CopyIcon, TerminalIcon } from "lucide-react";
import { toast } from "sonner";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useWorkflow } from "@/hooks/use-workflow";
import type { Project } from "@/lib/types";

type Props = { project: Project; onChecks: (checks: Project["checks"]) => void };

export default function GuidePanel({ project, onChecks }: Props) {
  const workflow = useWorkflow();
  // En la app de escritorio el puerto es otro (4317): se usa siempre el de esta ventana.
  const mcpUrl = `${typeof window === "undefined" ? "http://localhost:3000" : window.location.origin}/api/mcp`;
  const copy = async (label: string, text: string) => {
    await navigator.clipboard.writeText(text);
    toast(`${label} copiado`);
  };

  return (
    <div className="mx-auto max-w-[900px] px-6 py-10">
      <p className="eyebrow">El método</p>
      <h1 className="font-heading text-3xl font-bold tracking-tight">Guías y agentes</h1>
      <p className="mt-1 max-w-[62ch] font-serif text-[1.05rem] text-ink-soft italic">
        Cada fase tiene su principio, sus preguntas y un agente que lee y escribe en este vídeo.
      </p>

      <div className="naipe mt-6 p-6">
        <div className="flex items-center gap-2">
          <BotIcon className="size-5 text-acento" />
          <p className="font-heading text-lg font-bold">Conecta Claude por MCP una sola vez</p>
        </div>
        <pre className="mt-3 overflow-x-auto rounded-[10px] border-2 border-ink bg-ink px-4 py-3 font-mono text-xs text-paper">
          claude mcp add --transport http ytboard {mcpUrl}
        </pre>
      </div>

      <Accordion defaultValue={[project.stage]} className="mt-8 gap-4">
        {(workflow?.stages ?? []).map((stage) => {
          const g = { ...stage.guide, stage: stage.id };
          const current = g.stage === project.stage;
          const done = g.checklist.filter((_, i) => project.checks[`${g.stage}:${i}`]).length;
          const cmd = `/mcp__ytboard__guia-${g.stage} ${project.id}`;
          return (
            <AccordionItem
              key={g.stage}
              value={g.stage}
              className={`rounded-[14px] border-2 border-ink bg-card ${current ? "shadow-hard-lg" : "shadow-hard-sm"}`}
            >
              <AccordionTrigger className="items-center gap-3 px-5 py-4 hover:no-underline **:data-[slot=accordion-trigger-icon]:ml-0">
                <span className="size-3 shrink-0 rounded-full" style={{ background: stage.color }} />
                <span className="font-heading text-lg font-bold">{g.title || stage.label}</span>
                {current ? <Badge className="ml-1">Fase actual</Badge> : null}
                <span className="ml-auto pr-2 text-xs text-muted-foreground tabular-nums">
                  {done}/{g.checklist.length}
                </span>
              </AccordionTrigger>
              <AccordionContent className="grid gap-8 border-t-2 border-dashed border-line px-5 pt-5 pb-6 md:grid-cols-2">
                <div>
                  <blockquote className="border-l-[3px] border-acento pl-4 font-serif text-[1.05rem] text-ink-soft italic">
                    {g.principle}
                  </blockquote>
                  <p className="eyebrow mt-5 mb-2">Preguntas guía</p>
                  <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-soft marker:text-acento">
                    {g.questions.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="eyebrow mb-2">Checklist</p>
                  <div className="space-y-2.5">
                    {g.checklist.map((c, i) => {
                      const key = `${g.stage}:${i}`;
                      return (
                        <label key={key} className="flex items-start gap-2.5 text-sm">
                          <Checkbox
                            className="mt-0.5"
                            checked={!!project.checks[key]}
                            onCheckedChange={(v) => onChecks({ ...project.checks, [key]: v === true })}
                          />
                          <span className={project.checks[key] ? "text-muted-foreground line-through" : ""}>{c}</span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="eyebrow mt-6 mb-2">Agente de esta fase</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => copy("Comando", cmd)}>
                      <TerminalIcon data-icon="inline-start" /> Comando de Claude Code
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        copy(
                          "Prompt",
                          `${g.agent}\n\nPrincipio: ${g.principle}\n\nPreguntas:\n${g.questions.map((q) => `- ${q}`).join("\n")}\n\nVídeo: «${project.title}» (id ${project.id} en YTBoard).`,
                        )
                      }
                    >
                      <CopyIcon data-icon="inline-start" /> Prompt
                    </Button>
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>
          );
        })}
      </Accordion>
    </div>
  );
}
