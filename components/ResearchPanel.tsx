"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { BookOpenIcon, ExternalLinkIcon, LinkIcon, LoaderIcon, PresentationIcon, SearchIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { NoteRef, Project } from "@/lib/types";

type Hit = { path: string; title: string; folder: string; snippet: string };
type Note = { path: string; title: string; content: string; modified: string; uri: string | null };

type Props = {
  project: Project;
  onNotes: (notes: NoteRef[]) => void;
  onToBoard: (note: NoteRef & { snippet?: string; uri?: string | null }) => void;
};

/** Obsidian usa [[enlaces]] e incrustaciones ![[…]]: se muestran como texto. */
function obsidianToMarkdown(md: string) {
  return md
    .replace(/!\[\[[^\]]+\]\]/g, "")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "**$2**")
    .replace(/\[\[([^\]]+)\]\]/g, "**$1**")
    .replace(/^> \[!(\w+)\][+-]?\s*/gm, (_m, kind: string) => `> **${kind.toUpperCase()}** · `);
}

async function search(q: string): Promise<{ vault: string | null; results: Hit[] }> {
  const res = await fetch(`/api/notes/search?q=${encodeURIComponent(q)}`);
  return res.ok ? res.json() : { vault: null, results: [] };
}

export default function ResearchPanel({ project, onNotes, onToBoard }: Props) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [suggested, setSuggested] = useState<Hit[]>([]);
  const [vault, setVault] = useState<string | null | undefined>(undefined);
  const [searching, setSearching] = useState(false);
  const [reading, setReading] = useState<Note | null>(null);
  const [current, setCurrent] = useState<string | null>(project.notes[0]?.path ?? null);

  // Sugerencias a partir del título del vídeo.
  useEffect(() => {
    let cancel = false;
    search(project.title).then((r) => {
      if (cancel) return;
      setVault(r.vault);
      setSuggested(r.results.filter((h) => !project.notes.some((n) => n.path === h.path)).slice(0, 5));
    });
    return () => {
      cancel = true;
    };
    // Solo al abrir la pestaña.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let cancel = false;
    const t = setTimeout(async () => {
      setSearching(true);
      const r = await search(q);
      if (!cancel) {
        setHits(r.results);
        setSearching(false);
      }
    }, 250);
    return () => {
      cancel = true;
      clearTimeout(t);
    };
  }, [query]);

  useEffect(() => {
    if (!current) return;
    let cancel = false;
    fetch(`/api/notes/read?path=${encodeURIComponent(current)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((n) => !cancel && setReading(n));
    return () => {
      cancel = true;
    };
  }, [current]);

  const linked = new Set(project.notes.map((n) => n.path));
  const link = (h: Hit) => {
    if (!linked.has(h.path)) onNotes([...project.notes, { path: h.path, title: h.title }]);
    setCurrent(h.path);
  };
  const unlink = (path: string) => {
    onNotes(project.notes.filter((n) => n.path !== path));
    if (current === path) setCurrent(null);
  };

  const list = query.trim().length >= 2 ? hits : null;

  if (vault === null)
    return (
      <div className="m-auto max-w-md py-20 text-center">
        <p className="text-acento">♦ ♦ ♦</p>
        <p className="font-heading text-2xl font-bold">No encuentro tu vault de Obsidian</p>
        <p className="mt-2 text-muted-foreground">Indica su carpeta en Ajustes y podrás asociar notas a cada vídeo.</p>
        <Button className="mt-4" nativeButton={false} render={<Link href="/ajustes" />}>
          Ir a Ajustes
        </Button>
      </div>
    );

  return (
    <div className="grid h-full min-h-0 md:grid-cols-[380px_1fr]">
      <aside className="flex min-h-0 flex-col border-r-2 border-ink bg-background/80">
        <div className="space-y-3 p-5">
          <div>
            <p className="eyebrow">Investigación</p>
            <h2 className="font-hand text-2xl leading-tight font-bold">Las notas viven en Obsidian</h2>
          </div>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Buscar en el vault"
              placeholder={vault ? `Buscar en «${vault}»…` : "Buscar en el vault…"}
              className="pl-8"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {searching ? <LoaderIcon className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground" /> : null}
          </div>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-6 px-5 pb-6">
            {list ? (
              <HitList title={`${list.length} resultados`} hits={list} linked={linked} onLink={link} onOpen={(h) => setCurrent(h.path)} />
            ) : (
              <>
                <section>
                  <p className="eyebrow mb-2">Asociadas a este vídeo</p>
                  {project.notes.length ? (
                    <ul className="space-y-1.5">
                      {project.notes.map((n) => (
                        <li key={n.path} className="group flex items-center gap-1">
                          <button
                            onClick={() => setCurrent(n.path)}
                            className={`min-w-0 flex-1 rounded-[8px] px-2.5 py-1.5 text-left text-sm ${current === n.path ? "bg-ink text-paper" : "hover:bg-paper-2"}`}
                          >
                            <span className="block truncate font-semibold">{n.title}</span>
                            <span className={`block truncate text-xs ${current === n.path ? "opacity-70" : "text-muted-foreground"}`}>{n.path}</span>
                          </button>
                          <Button variant="ghost" size="icon-xs" aria-label="Quitar del vídeo" className="opacity-0 group-hover:opacity-100" onClick={() => unlink(n.path)}>
                            <XIcon />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">Busca notas arriba y asócialas: quedan a mano aquí, en la pizarra y para los agentes.</p>
                  )}
                </section>
                {suggested.filter((h) => !linked.has(h.path)).length ? (
                  <HitList
                    title="Sugeridas por el título"
                    hits={suggested.filter((h) => !linked.has(h.path))}
                    linked={linked}
                    onLink={link}
                    onOpen={(h) => setCurrent(h.path)}
                  />
                ) : null}
              </>
            )}
          </div>
        </ScrollArea>
      </aside>

      <section className="min-h-0 overflow-y-auto">
        {reading ? (
          <article className="mx-auto max-w-[720px] px-8 py-10">
            <div className="mb-6 flex flex-wrap items-center gap-2">
              <p className="eyebrow mr-auto truncate">{reading.path.replace(/\/[^/]+$/, "") || "Vault"}</p>
              {!linked.has(reading.path) ? (
                <Button size="sm" onClick={() => link({ path: reading.path, title: reading.title, folder: "", snippet: "" })}>
                  <LinkIcon data-icon="inline-start" /> Asociar al vídeo
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  onToBoard({ path: reading.path, title: reading.title, uri: reading.uri, snippet: reading.content.replace(/\s+/g, " ").slice(0, 180) })
                }
              >
                <PresentationIcon data-icon="inline-start" /> A la pizarra
              </Button>
              {reading.uri ? (
                <Button variant="outline" size="sm" nativeButton={false} render={<a href={reading.uri} />}>
                  Abrir en Obsidian <ExternalLinkIcon data-icon="inline-end" />
                </Button>
              ) : null}
            </div>
            <h1 className="mb-6 font-heading text-4xl font-extrabold tracking-tight">{reading.title}</h1>
            <div className="note-prose">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a> }}
              >
                {obsidianToMarkdown(reading.content)}
              </ReactMarkdown>
            </div>
          </article>
        ) : (
          <div className="grid h-full place-items-center p-10 text-center text-muted-foreground">
            <div>
              <BookOpenIcon className="mx-auto mb-3 size-8 text-acento" />
              <p className="font-heading text-xl font-bold text-foreground">Elige una nota para leerla</p>
              <p className="mt-1 max-w-sm">Solo lectura: YTBoard nunca modifica tu vault.</p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function HitList({ title, hits, linked, onLink, onOpen }: { title: string; hits: Hit[]; linked: Set<string>; onLink: (h: Hit) => void; onOpen: (h: Hit) => void }) {
  return (
    <section>
      <p className="eyebrow mb-2">{title}</p>
      <ul className="space-y-2">
        {hits.map((h) => (
          <li key={h.path} className="rounded-[10px] border border-line bg-card p-2.5 text-sm">
            <button onClick={() => onOpen(h)} className="block w-full text-left">
              <span className="block truncate font-semibold hover:text-acento">{h.title}</span>
              {h.folder ? <span className="block truncate text-xs text-muted-foreground">{h.folder}</span> : null}
              <span className="mt-1 line-clamp-2 block font-serif text-xs text-ink-soft">{h.snippet}</span>
            </button>
            <div className="mt-1.5 flex justify-end">
              {linked.has(h.path) ? (
                <span className="text-xs text-muted-foreground">Asociada</span>
              ) : (
                <Button variant="link" size="xs" className="px-0" onClick={() => onLink(h)}>
                  <LinkIcon data-icon="inline-start" /> Asociar al vídeo
                </Button>
              )}
            </div>
          </li>
        ))}
        {!hits.length ? <li className="text-sm text-muted-foreground">Nada con esas palabras.</li> : null}
      </ul>
    </section>
  );
}
