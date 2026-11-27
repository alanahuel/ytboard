import { connection } from "next/server";
import { getPlanning, getWorkflow, planVideos } from "@/lib/db";

/** Todo lo que necesitan el calendario y las métricas; los cálculos se hacen en lib/planning.ts. */
export async function GET() {
  await connection();
  return Response.json({ planning: getPlanning(), workflow: getWorkflow(), videos: planVideos() });
}
