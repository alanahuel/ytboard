import Dashboard from "@/components/Dashboard";

// El tablero carga sus datos en el cliente (SQLite local vía /api); no se valida como navegación instantánea.
export const instant = false;

export default function Home() {
  return <Dashboard />;
}
