import Link from "next/link";
import { CalendarDaysIcon, ChartNoAxesColumnIcon, KanbanIcon, SettingsIcon } from "lucide-react";

const LINKS = [
  { href: "/", label: "Pipeline", icon: KanbanIcon },
  { href: "/calendario", label: "Calendario", icon: CalendarDaysIcon },
  { href: "/metricas", label: "Métricas", icon: ChartNoAxesColumnIcon },
  { href: "/ajustes", label: "Ajustes", icon: SettingsIcon },
] as const;

/** Navegación principal en píldoras, como app.alannahuel.com (la activa, en tinta). */
export function MainNav({ current }: { current: (typeof LINKS)[number]["href"] }) {
  return (
    <nav className="flex gap-1 overflow-x-auto">
      {LINKS.map(({ href, label, icon: Icon }) =>
        href === current ? (
          <span key={href} aria-current="page" className="flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-paper">
            <Icon className="size-4" /> {label}
          </span>
        ) : (
          <Link key={href} href={href} className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-ink-soft hover:bg-paper-2">
            <Icon className="size-4" /> <span className="max-md:hidden">{label}</span>
          </Link>
        ),
      )}
    </nav>
  );
}
