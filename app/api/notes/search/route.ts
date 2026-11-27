import { connection } from "next/server";
import { fail } from "@/lib/http";
import { searchNotes, vaultStats } from "@/lib/obsidian";

export async function GET(req: Request) {
  await connection();
  try {
    const q = new URL(req.url).searchParams.get("q") ?? "";
    return Response.json({ vault: vaultStats().name, results: searchNotes(q) });
  } catch (e) {
    return fail(e);
  }
}
