<p align="center"><img src="build/icon.png" width="96" alt="" /></p>

<h1 align="center">YTBoard</h1>

<p align="center"><strong>Primero la historia, luego la técnica.</strong><br/>
Una app de escritorio para llevar tus vídeos de YouTube de la idea a la publicación: pizarra, guion por fases, calendario editorial y métricas, conectada con Todoist, Obsidian y Claude.</p>

<p align="center">
  <a href="https://github.com/alanahuel/ytboard/releases/latest">Descargar</a> ·
  <a href="https://alannahuel.com/ytboard">Web</a> ·
  <a href="#english">English</a>
</p>

![El pipeline de vídeos](docs/pipeline.png)

## Qué hace

- **Pipeline con fases guiadas.**
  - Un kanban de tus vídeos. Cada fase tiene principio, preguntas y checklist, así que no es solo una columna.
  - Por defecto sigue el método de los 4 guiones de [Christian Belmont](https://www.youtube.com/watch?v=O6LgWnITTEg): narrativo, técnico, imaginario visual y factores de retención, más marca personal.
  - Las fases se renombran, reordenan arrastrando y amplían, con fases sugeridas como Investigación o Título y miniatura.
- **Pizarra infinita** para cada vídeo:
  - Notas, texto, formas, marcos que contienen lo que sueltas dentro y conectores con etiqueta.
  - Imágenes que pegas o arrastras, referencias de YouTube y listas.
  - Deshacer, copiar y pegar, y exportar a PNG.
- **Guion por fases:** historia, escenas con plano, diálogo y efecto en código de colores, hook, necesidad, CTA, y guion de montaje.
- **Calendario editorial.**
  - Elige tu ritmo (por ejemplo, un vídeo a la semana los viernes) y un patrón de vídeos *ensayo* (con investigación) y *ligeros*.
  - El calendario planifica hacia atrás: te dice en qué fase debería estar cada vídeo hoy para llegar a tiempo, y qué vídeo puede cubrir un hueco libre.
- **Métricas automáticas.**
  - Cada cambio de fase queda registrado solo. Ves los días por fase, las semanas cumplidas y el tiempo de empezar a publicar.
  - Recibes consejos (cuello de botella, vídeos parados, recámara) y las estimaciones aprenden de tus tiempos reales.
- **Todoist en los dos sentidos.**
  - Cada vídeo es una tarjeta en tu tablero, que cambia de sección con la fase.
  - Sus tareas se ven, se crean y se cierran desde la app, y la checklist se sincroniza con ellas.
  - La fecha de publicación va a la tarjeta como fecha límite.
- **Investigación con Obsidian:** busca en tu vault, asocia notas a cada vídeo, léelas y llévalas a la pizarra. Solo lectura: nunca escribe en él.
- **Servidor MCP para agentes.** Conecta Claude (u otro cliente MCP) y tendrás un agente guía por fase y una revisión semanal. Pueden leer y escribir guiones, escenas, notas, tareas y el calendario.
- **Local.** Tus datos viven en tu ordenador (SQLite). Nada se sube a ningún sitio salvo lo que tú conectes (Todoist).

| | |
|---|---|
| ![Pizarra](docs/pizarra.png) | ![Guion](docs/guion.png) |
| ![Calendario editorial](docs/calendario.png) | ![Métricas](docs/metricas.png) |

## Instalar

Descarga la última versión en [Releases](https://github.com/alanahuel/ytboard/releases/latest):

| Sistema | Archivo |
|---|---|
| macOS (Apple Silicon) | `YTBoard-arm64.dmg` |
| Windows | `YTBoard-x64-setup.exe` |
| Linux | `YTBoard-x86_64.AppImage` o `YTBoard-amd64.deb` |

La app no está firmada:
- **macOS:** la primera vez, clic derecho → Abrir.
- **Windows:** si SmartScreen avisa, «Más información» → «Ejecutar de todas formas».
- **AppImage:** `chmod +x YTBoard-x86_64.AppImage`.

Los datos se guardan en la carpeta de usuario de la app (`~/.config/YTBoard/data` en Linux, `~/Library/Application Support/YTBoard/data` en macOS, `%APPDATA%\YTBoard\data` en Windows).

### Conectar Claude (MCP)

Con la app abierta:

```bash
claude mcp add --transport http ytboard http://localhost:4317/api/mcp
```

- **Herramientas:**
  - Vídeos: `list_projects`, `get_project`, `create_project`, `update_project`.
  - Guion y pizarra: `update_script`, `add_scene`, `update_scene`, `delete_scene`, `add_board_note`.
  - Ideas: `list_ideas`, `add_idea`, `promote_idea`.
  - Método y planificación: `get_method`, `get_plan`, `schedule_video`.
  - Todoist: `todoist_tasks`, `todoist_add_task`, `todoist_complete_task`, `todoist_push_checklist`.
  - Obsidian: `search_notes`, `read_note`, `link_note`.
- **Prompts:** un agente guía por fase (`guia-<fase>`) y `revision-semanal`.
- **Seguridad:** el servidor solo acepta peticiones locales.

### Todoist y Obsidian

En **Ajustes**:
- **Todoist:** pega tu token (Todoist → Ajustes → Integraciones → Desarrollador). Se guarda en un archivo local solo legible por tu usuario y nunca vuelve al navegador. Después elige el proyecto que hace de tablero de YouTube y en qué sección va cada fase.
- **Obsidian:** indica la carpeta de tu vault.

## Desarrollo

Necesitas Node 24+ y [pnpm](https://pnpm.io).

```bash
pnpm install
pnpm dev              # web en http://localhost:3000 (datos en ./data)
pnpm desktop:dev      # lo mismo dentro de la ventana de Electron
pnpm desktop:dist     # instalador para tu sistema en dist/
```

- **Stack:** Next.js 16, React 19, [React Flow](https://reactflow.dev), shadcn/ui (Base UI), Tailwind 4, `node:sqlite`, el SDK de MCP y Electron.
- **App de escritorio:** Electron arranca el servidor Next *standalone* con su propio Node en `127.0.0.1:4317`. `scripts/prepare-desktop.mjs` deja ese servidor autocontenido y `electron/server-guard.cjs` lo cierra si la app se cae.
- **Releases:** se publican con una etiqueta `vX.Y.Z`; ver `.github/workflows/release.yml`.

| Carpeta | Qué hay |
|---|---|
| `lib/method.ts` | El método de guionización: fases, preguntas, checklists y agentes por defecto |
| `lib/workflow.ts` | Flujo editable y fases sugeridas |
| `lib/planning.ts` | Calendario, estimaciones aprendidas, métricas y consejos (funciones puras) |
| `lib/todoist.ts` · `lib/obsidian.ts` · `lib/mcp.ts` | Integraciones y servidor MCP |
| `components/board/` | La pizarra |
| `electron/` · `electron-builder.yml` | App de escritorio |

## Licencia

[PolyForm Noncommercial 1.0.0](LICENSE): **código disponible, uso no comercial.**

- **Puedes:** usar YTBoard, estudiarlo, modificarlo y compartirlo gratis, para ti, tu canal o una organización sin ánimo de lucro.
- **No puedes:** venderlo, ofrecerlo como servicio de pago ni usarlo con fines comerciales.
- **Crédito obligatorio:** cualquier copia o versión modificada debe conservar el aviso `Required Notice: Copyright (c) 2026 Alan Nahuel (https://alannahuel.com)`.

Para un uso comercial, [escríbeme](https://alannahuel.com).

---

<a id="english"></a>

## English

**YTBoard** is a desktop app to take YouTube videos from idea to upload. It includes:
- a guided pipeline with editable stages;
- a Miro-style whiteboard;
- a script editor;
- an editorial calendar that plans backwards from your publishing rhythm;
- automatic metrics with advice;
- two-way Todoist sync;
- Obsidian research notes;
- an MCP server for AI agents.

The interface is in Spanish.

Download it from [Releases](https://github.com/alanahuel/ytboard/releases/latest). Licensed under [PolyForm Noncommercial 1.0.0](LICENSE): free for noncommercial use, attribution required, no selling.
