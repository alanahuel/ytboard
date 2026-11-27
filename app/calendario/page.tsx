import Calendar from "@/components/Calendar";

// Datos locales cargados en el cliente desde /api; no se valida como navegación instantánea.
export const instant = false;

export default function Page() {
  return <Calendar />;
}
