// Envoltorio de escritorio de YTBoard (mismo patrón que Naipes):
// - En desarrollo (YTB_DEV_URL) abre la ventana sobre `next dev`.
// - Empaquetado, arranca el servidor Next standalone con el Node de Electron
//   (ELECTRON_RUN_AS_NODE) en 127.0.0.1 y abre la ventana cuando responde.
// Los datos viven en la carpeta de usuario (~/.config/YTBoard/data en Linux).
const { app, BrowserWindow, Menu, dialog, shell } = require("electron");
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");

// Puerto fijo para que la URL del MCP (http://localhost:4317/api/mcp) no cambie entre arranques.
const PORT = Number(process.env.YTB_PORT || 4317);
const DEV_URL = process.env.YTB_DEV_URL;
let server = null;
let win = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

function ping(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(res.statusCode !== undefined && res.statusCode < 500);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitFor(url, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await ping(url)) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

async function startServer() {
  const base = `http://127.0.0.1:${PORT}`;
  // Si una instancia anterior se cayó, su servidor se cierra solo en ~2 s (server-guard.cjs).
  for (let i = 0; i < 8 && (await ping(`${base}/api/ideas`)); i++) await new Promise((r) => setTimeout(r, 500));
  if (await ping(`${base}/api/ideas`)) {
    throw new Error(`El puerto ${PORT} ya está ocupado. Cierra la otra instancia o arranca con YTB_PORT=<otro puerto>.`);
  }
  const dir = path.join(process.resourcesPath, "server");
  server = spawn(process.execPath, ["--require", path.join(process.resourcesPath, "server-guard.cjs"), path.join(dir, "server.js")], {
    cwd: dir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      YTB_PARENT_PID: String(process.pid),
      NODE_ENV: "production",
      PORT: String(PORT),
      HOSTNAME: "127.0.0.1",
      YTBOARD_DATA_DIR: path.join(app.getPath("userData"), "data"),
    },
    stdio: ["ignore", "inherit", "inherit"],
  });
  server.on("exit", (code) => {
    server = null;
    if (code && !app.isQuitting) {
      dialog.showErrorBox("YTBoard", `El servidor interno se ha cerrado (código ${code}).`);
      app.quit();
    }
  });
  if (!(await waitFor(`${base}/api/ideas`, 30000))) throw new Error("El servidor interno no arrancó a tiempo.");
  return `http://localhost:${PORT}`;
}

function createWindow(url) {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    title: "YTBoard",
    // YTB_HIDDEN=1: ventana sin mostrar, para pruebas automáticas del empaquetado.
    show: !process.env.YTB_HIDDEN,
    backgroundColor: "#f7f1e3",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "..", "build", "icon.png"),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  // Los enlaces externos (YouTube, Todoist…) se abren en el navegador y las notas
  // (obsidian://) en Obsidian; nunca dentro de la ventana de la app.
  const external = /^(https?:|obsidian:)/;
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (external.test(target)) shell.openExternal(target);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, target) => {
    if (!target.startsWith(url)) {
      e.preventDefault();
      if (external.test(target)) shell.openExternal(target);
    }
  });
  win.loadURL(url);
}

app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(async () => {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: "fileMenu", label: "Archivo" },
      { role: "editMenu", label: "Edición" },
      { role: "viewMenu", label: "Ver" },
      { role: "windowMenu", label: "Ventana" },
    ]),
  );
  try {
    const url = DEV_URL || (await startServer());
    createWindow(url);
  } catch (e) {
    dialog.showErrorBox("YTBoard", String(e && e.message ? e.message : e));
    app.quit();
  }
});

app.on("before-quit", () => {
  app.isQuitting = true;
  if (server) server.kill();
});
app.on("window-all-closed", () => app.quit());
