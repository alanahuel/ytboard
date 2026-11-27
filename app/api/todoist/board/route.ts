import { connection } from "next/server";
import { linkedCardIds } from "@/lib/db";
import { fail } from "@/lib/http";
import { boardCards } from "@/lib/todoist";

export async function GET() {
  await connection();
  try {
    return Response.json(await boardCards(linkedCardIds()));
  } catch (e) {
    return fail(e);
  }
}
