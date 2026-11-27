import "server-only";
import { TodoistError } from "./todoist";

/** Respuesta de error uniforme para las rutas (mensajes en español, sin trazas). */
export function fail(e: unknown) {
  const status = e instanceof TodoistError ? e.status : 400;
  return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: status >= 400 ? status : 400 });
}

export function appOrigin(req: Request) {
  return new URL(req.url).origin;
}
