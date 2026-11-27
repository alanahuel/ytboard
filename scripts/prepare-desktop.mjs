// Prepara el servidor que viaja dentro de la app de escritorio:
// copia .next/standalone (resolviendo los enlaces de pnpm) a .desktop/server
// y le añade .next/static y public, que `next build` no incluye.
import { cpSync, existsSync, readdirSync, realpathSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const standalone = path.join(root, ".next", "standalone");
const out = path.join(root, ".desktop", "server");
if (!existsSync(path.join(standalone, "server.js"))) {
  console.error("Falta .next/standalone/server.js: ejecuta `next build` antes.");
  process.exit(1);
}
rmSync(path.join(root, ".desktop"), { recursive: true, force: true });
// Los enlaces de pnpm a paquetes excluidos del trazado (sharp) quedan rotos: se omiten.
const resolves = (src) => {
  try {
    statSync(src);
    return true;
  } catch {
    return false;
  }
};
cpSync(standalone, out, { recursive: true, dereference: true, filter: resolves });
// pnpm deja las dependencias en node_modules/.pnpm y las encuentra gracias a sus enlaces
// (y al NODE_PATH de sus scripts). Dentro de la app no hay nada de eso: se aplanan a
// node_modules/<paquete>, como haría npm, y se elimina .pnpm.
const nm = path.join(out, "node_modules");
const virtual = path.join(nm, ".pnpm", "node_modules");
if (existsSync(virtual)) {
  for (const entry of readdirSync(virtual)) {
    const names = entry.startsWith("@") ? readdirSync(path.join(virtual, entry)).map((n) => `${entry}/${n}`) : [entry];
    for (const name of names) {
      const to = path.join(nm, name);
      if (existsSync(to)) continue;
      cpSync(path.join(virtual, name), to, { recursive: true, dereference: true, filter: resolves });
    }
  }
  rmSync(path.join(nm, ".pnpm"), { recursive: true, force: true });
}
// El trazado de Next omite los runtimes de producción que cargan las rutas API
// (p. ej. app-route-turbo.runtime.prod.js): se copian del paquete instalado.
const nextReal = realpathSync(path.join(root, "node_modules", "next"));
const runtimes = path.join("dist", "compiled", "next-server");
for (const f of readdirSync(path.join(nextReal, runtimes))) {
  const to = path.join(nm, "next", runtimes, f);
  if (f.endsWith(".prod.js") && !existsSync(to)) cpSync(path.join(nextReal, runtimes, f), to);
}
cpSync(path.join(root, ".next", "static"), path.join(out, ".next", "static"), { recursive: true });
if (existsSync(path.join(root, "public"))) cpSync(path.join(root, "public"), path.join(out, "public"), { recursive: true });
// Seguridad: ni datos locales ni secretos dentro del paquete.
for (const p of ["data", ".env", ".env.local", ".env.production"]) rmSync(path.join(out, p), { recursive: true, force: true });
console.log("Servidor de escritorio listo en .desktop/server");
