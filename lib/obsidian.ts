import "server-only";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { getSetting } from "./db";

// Lectura del vault de Obsidian (solo lectura: YTBoard nunca escribe en él).
// Índice en memoria de todas las notas .md, refrescado por fecha de modificación,
// para que buscar entre miles de notas sea instantáneo.

/** Si no se ha elegido vault, se prueba en carpetas habituales (la primera que sea un vault de Obsidian). */
const CANDIDATES = [
  process.env.YTBOARD_OBSIDIAN_VAULT,
  path.join(os.homedir(), "Obsidian"),
  path.join(os.homedir(), "Documents", "Obsidian"),
  path.join(os.homedir(), "Documentos", "Obsidian"),
].filter(Boolean) as string[];

const isVault = (dir: string) => existsSync(path.join(dir, ".obsidian"));
const SKIP = new Set([".obsidian", ".git", ".trash", "node_modules"]);
const MAX_NOTE = 400_000;

export function vaultPath(): string | null {
  const v = getSetting<string | null>("obsidian.vault", null) ?? CANDIDATES.find(isVault) ?? null;
  return v && existsSync(v) && statSync(v).isDirectory() ? v : null;
}

export function vaultName(vault = vaultPath()) {
  return vault ? path.basename(vault) : null;
}

/** Ruta absoluta segura dentro del vault (nada de salir con «..» ni de leer otra cosa que .md). */
export function resolveNote(rel: string) {
  const vault = vaultPath();
  if (!vault) throw new Error("No hay vault de Obsidian configurado");
  const abs = path.resolve(vault, rel);
  if (!abs.startsWith(vault + path.sep) || !abs.endsWith(".md")) throw new Error("Ruta de nota no válida");
  return abs;
}

type Entry = { rel: string; title: string; folder: string; text: string; lower: string; mtime: number };
const g = globalThis as unknown as { __ytbIndex?: { vault: string; at: number; entries: Map<string, Entry> } };

function walk(dir: string, vault: string, out: string[]) {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (d.name.startsWith(".") || SKIP.has(d.name)) continue;
    const full = path.join(dir, d.name);
    if (d.isDirectory()) walk(full, vault, out);
    else if (d.isFile() && d.name.endsWith(".md")) out.push(full);
  }
}

function index(): Map<string, Entry> {
  const vault = vaultPath();
  if (!vault) return new Map();
  const cached = g.__ytbIndex;
  if (cached && cached.vault === vault && Date.now() - cached.at < 30_000) return cached.entries;
  const entries = cached?.vault === vault ? cached.entries : new Map<string, Entry>();
  const files: string[] = [];
  walk(vault, vault, files);
  const alive = new Set<string>();
  for (const abs of files) {
    const rel = path.relative(vault, abs);
    alive.add(rel);
    let st;
    try {
      st = statSync(abs);
    } catch {
      continue;
    }
    const prev = entries.get(rel);
    if (prev && prev.mtime === st.mtimeMs) continue;
    let text = "";
    try {
      text = st.size > MAX_NOTE ? readFileSync(abs, "utf8").slice(0, MAX_NOTE) : readFileSync(abs, "utf8");
    } catch {}
    entries.set(rel, {
      rel,
      title: path.basename(rel, ".md"),
      folder: path.dirname(rel) === "." ? "" : path.dirname(rel),
      text,
      lower: fold(`${rel}\n${text}`),
      mtime: st.mtimeMs,
    });
  }
  for (const rel of entries.keys()) if (!alive.has(rel)) entries.delete(rel);
  g.__ytbIndex = { vault, at: Date.now(), entries };
  return entries;
}

function fold(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export type NoteHit = { path: string; title: string; folder: string; snippet: string; modified: string };

/** Busca notas cuyo título, carpeta o texto contengan todas las palabras. */
export function searchNotes(query: string, limit = 25): NoteHit[] {
  const terms = fold(query).split(/\s+/).filter((t) => t.length > 1);
  if (!terms.length) return [];
  const hits: { e: Entry; score: number }[] = [];
  for (const e of index().values()) {
    if (!terms.every((t) => e.lower.includes(t))) continue;
    const title = fold(e.title);
    let score = 0;
    for (const t of terms) score += title.includes(t) ? 10 : fold(e.folder).includes(t) ? 4 : 1;
    if (title === fold(query)) score += 50;
    hits.push({ e, score: score + e.mtime / 1e13 });
  }
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ e }) => ({ path: e.rel, title: e.title, folder: e.folder, snippet: snippet(e.text, terms), modified: new Date(e.mtime).toISOString() }));
}

function snippet(text: string, terms: string[]) {
  const body = stripFrontmatter(text);
  const lower = fold(body);
  const at = Math.max(0, Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0), body.length));
  const start = Math.max(0, at - 60);
  return (start ? "…" : "") + body.slice(start, start + 220).replace(/\s+/g, " ").trim() + "…";
}

export function stripFrontmatter(text: string) {
  return text.replace(/^---\n[\s\S]*?\n---\n?/, "");
}

export function readNote(rel: string) {
  const abs = resolveNote(rel);
  const st = statSync(abs);
  const text = readFileSync(abs, "utf8").slice(0, MAX_NOTE);
  return { path: rel, title: path.basename(rel, ".md"), content: stripFrontmatter(text), modified: st.mtime.toISOString(), uri: obsidianUri(rel) };
}

export function obsidianUri(rel: string) {
  const name = vaultName();
  return name ? `obsidian://open?vault=${encodeURIComponent(name)}&file=${encodeURIComponent(rel.replace(/\.md$/, ""))}` : null;
}

export function vaultStats() {
  const vault = vaultPath();
  return { vault, name: vaultName(vault), notes: vault ? index().size : 0 };
}
