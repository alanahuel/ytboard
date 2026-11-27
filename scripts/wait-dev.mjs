// Espera a que `next dev` responda antes de abrir la ventana de Electron.
const url = process.argv[2] ?? "http://127.0.0.1:3000/api/ideas";
const end = Date.now() + 120_000;
while (Date.now() < end) {
  try {
    const res = await fetch(url);
    if (res.status < 500) process.exit(0);
  } catch {}
  await new Promise((r) => setTimeout(r, 500));
}
console.error(`No responde ${url}`);
process.exit(1);
