// Se carga con --require en el servidor interno: si la app de escritorio muere
// (incluso por un cuelgue, sin pasar por before-quit), el servidor se cierra solo
// en vez de quedarse huérfano ocupando el puerto.
const parent = Number(process.env.YTB_PARENT_PID);
if (parent) {
  setInterval(() => {
    try {
      process.kill(parent, 0);
    } catch {
      process.exit(0);
    }
  }, 1500).unref();
}
