import { Suspense } from "react";
import Workspace from "@/components/Workspace";

async function ProjectWorkspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Workspace id={id} />;
}

export default function Page(props: PageProps<"/p/[id]">) {
  return (
    <Suspense fallback={<div className="p-10 text-zinc-500">Cargando…</div>}>
      <ProjectWorkspace params={props.params} />
    </Suspense>
  );
}
