"use client";

import Link from "next/link";
import { MoonIcon, SunIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Logo de la familia alannahuel.com: naipe con inicial y punto rojo, nombre a mano. */
export function Brand() {
  return (
    <Link href="/" className="flex flex-none items-center gap-2 no-underline">
      <span className="relative grid h-9 w-[30px] place-items-center rounded-md border-2 border-ink bg-card font-heading text-[1.05rem] font-extrabold shadow-hard-sm">
        Y
        <span className="absolute right-1 bottom-1 size-[5px] rounded-full bg-acento" />
      </span>
      <span className="font-hand text-[1.45rem] leading-none font-bold text-acento max-sm:hidden">YTBoard</span>
    </Link>
  );
}

/** Alterna papel (claro) y pizarra (oscuro); la elección se guarda en localStorage. */
export function ThemeToggle() {
  const toggle = () => {
    const dark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem("theme", dark ? "dark" : "light");
    } catch {}
  };
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon" aria-label="Cambiar entre papel y pizarra" onClick={toggle} />}>
        <SunIcon className="hidden dark:block" />
        <MoonIcon className="dark:hidden" />
      </TooltipTrigger>
      <TooltipContent>Papel / pizarra</TooltipContent>
    </Tooltip>
  );
}

/** Barra superior de la app (como app.alannahuel.com): papel, borde de tinta de 2 px. */
export function AppBar({ children }: { children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-40 flex min-h-14 items-center gap-3.5 border-b-2 border-ink bg-background px-4 md:px-6">
      <Brand />
      {children}
      <ThemeToggle />
    </header>
  );
}
