import { connection } from "next/server";
import { fail } from "@/lib/http";
import { readNote } from "@/lib/obsidian";

export async function GET(req: Request) {
  await connection();
  try {
    return Response.json(readNote(new URL(req.url).searchParams.get("path") ?? ""));
  } catch (e) {
    return fail(e);
  }
}
