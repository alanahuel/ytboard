import Settings from "@/components/Settings";

// Los ajustes se cargan en el cliente desde /api; no se validan como navegación instantánea.
export const instant = false;

export default function Page() {
  return <Settings />;
}
