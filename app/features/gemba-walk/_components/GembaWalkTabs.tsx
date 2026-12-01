import CalendarMonthIcon from "@mui/icons-material/CalendarMonthOutlined";
import ListAltIcon from "@mui/icons-material/ListAltOutlined";

import CardTabs from "@shared/components/CardTabs";
import { usePathname, useRouter } from "@shared/navigation";

// Recorridos y calendario son dos rutas (enlaces y acceso por menú) que se ven
// como pestañas. Antes se cambiaba con "Ver calendario" y "Regresar".
const GEMBA_WALK_TABS = [
  {
    url: "/gemba-walk",
    title: "Recorridos",
    icon: <ListAltIcon />,
    description: "Recorridos registrados, con filtros",
  },
  {
    url: "/gemba-walk/schedule",
    title: "Calendario",
    icon: <CalendarMonthIcon />,
    description: "Recorridos programados por mes y año",
  },
];

export default function GembaWalkTabs() {
  const pathname = usePathname();
  const router = useRouter();
  const value = Math.max(
    0,
    GEMBA_WALK_TABS.findIndex((tab) => tab.url === pathname),
  );

  return (
    <CardTabs
      items={GEMBA_WALK_TABS}
      value={value}
      onChange={(index) => router.push(GEMBA_WALK_TABS[index].url, { crossfade: true })}
      idPrefix="gemba-walk-view"
      ariaLabel="Vistas de Gemba Walk"
      heading="Elige qué ver"
    />
  );
}
