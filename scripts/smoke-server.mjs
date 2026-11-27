// Arranca el servidor ya preparado (.desktop/server) con el Node de Electron, como
// lo hará la app, y comprueba páginas, API y MCP. Falla si algo no responde.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const electron = require("electron"); // ruta al binario de Electron
const dir = path.resolve(".desktop/server");
const data = mkdtempSync(path.join(os.tmpdir(), "ytboard-smoke-"));
const port = 4399;
const child = spawn(electron, [path.join(dir, "server.js")], {
  cwd: dir,
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", NODE_ENV: "production", PORT: String(port), HOSTNAME: "127.0.0.1", YTBOARD_DATA_DIR: data, NODE_PATH: "" },
  stdio: ["ignore", "inherit", "inherit"],
});
const base = `http://127.0.0.1:${port}`;
let ok = false;
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${base}/api/ideas`)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  const checks = [
    ["/", (r) => r.ok],
    ["/calendario", (r) => r.ok],
    ["/api/workflow", (r) => r.ok],
    ["/api/planning", (r) => r.ok],
  ];
  for (const [p, test] of checks) {
    const r = await fetch(base + p);
    if (!test(r)) throw new Error(`${p} → ${r.status}`);
    console.log(`ok ${p}`);
  }
  const created = await fetch(`${base}/api/projects`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: "smoke" }) });
  if (created.status !== 201) throw new Error(`crear vídeo → ${created.status}`);
  const mcp = await fetch(`http://localhost:${port}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  const tools = (await mcp.json()).result?.tools?.length;
  if (!tools) throw new Error("MCP sin herramientas");
  console.log(`ok MCP (${tools} herramientas)`);
  ok = true;
} catch (e) {
  console.error("Smoke test falló:", e.message);
} finally {
  // Esperar a que el servidor se cierre: en Windows la base de datos sigue bloqueada mientras tanto.
  const exited = new Promise((r) => child.once("exit", r));
  child.kill();
  await Promise.race([exited, new Promise((r) => setTimeout(r, 5000))]);
  try {
    rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch {
    // Una carpeta temporal que no se puede borrar no invalida la prueba.
  }
}
process.exit(ok ? 0 : 1);
