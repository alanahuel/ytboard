import { AlertTriangleIcon, CheckCircle2Icon, CircleDashedIcon, ClockIcon, FlaskConicalIcon, FeatherIcon, XCircleIcon } from "lucide-react";
import { KIND_HINT, KIND_LABEL, STATUS_LABEL, type Status, type VideoKind } from "@/lib/planning";

/** Tipo de vídeo: ensayo (matraz: investigación) o ligero (pluma). */
export function KindBadge({ kind, className = "" }: { kind: VideoKind; className?: string }) {
  const Icon = kind === "ensayo" ? FlaskConicalIcon : FeatherIcon;
  return (
    <span
      title={KIND_HINT[kind]}
      className={`inline-flex h-5 items-center gap-1 rounded-full border px-2 text-xs font-semibold whitespace-nowrap ${
        kind === "ensayo" ? "border-ink bg-ink text-paper" : "border-line bg-paper-2 text-ink-soft"
      } ${className}`}
    >
      <Icon className="size-3" /> {KIND_LABEL[kind]}
    </span>
  );
}

// Colores de estado reservados, siempre con icono y texto (nunca solo color).
const STATUS_STYLE: Record<Status, { icon: React.ElementType; cls: string }> = {
  publicado: { icon: CheckCircle2Icon, cls: "text-ink" },
  "a-tiempo": { icon: CheckCircle2Icon, cls: "text-ok" },
  justo: { icon: ClockIcon, cls: "text-[#a86b00] dark:text-[#f0b54a]" },
  "en-riesgo": { icon: AlertTriangleIcon, cls: "text-acento" },
  vencido: { icon: AlertTriangleIcon, cls: "text-acento" },
  "sin-fecha": { icon: CircleDashedIcon, cls: "text-muted-foreground" },
  idea: { icon: CircleDashedIcon, cls: "text-muted-foreground" },
  descartado: { icon: XCircleIcon, cls: "text-muted-foreground" },
};

export function StatusBadge({ status, className = "" }: { status: Status; className?: string }) {
  const { icon: Icon, cls } = STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${cls} ${className}`}>
      <Icon className="size-3.5" /> {STATUS_LABEL[status]}
    </span>
  );
}
