import { connection } from "next/server";
import { addIdea, listIdeas } from "@/lib/db";

export async function GET() {
  await connection();
  return Response.json(listIdeas());
}

export async function POST(req: Request) {
  const { text } = (await req.json()) as { text?: string };
  if (!text?.trim()) return Response.json({ error: "text required" }, { status: 400 });
  return Response.json(addIdea(text), { status: 201 });
}
