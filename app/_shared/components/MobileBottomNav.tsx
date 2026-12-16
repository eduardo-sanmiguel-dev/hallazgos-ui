import { ReactNode, useEffect, useState } from "react";

import Link from "@shared/components/AppLink";
import { usePathname, useTargetPathname } from "@shared/navigation";
import {
  preloadWhenIdle,
  shouldSkipIdlePreload,
  type NetworkConnectionLike,
} from "@shared/utils/routePreload";

import { Box } from "@mui/material";
import { ButtonBase } from "@mui/material";
import { Fab } from "@mui/material";
import { Paper } from "@mui/material";
import { Typography } from "@mui/material";
import { useMediaQuery } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { squashOnPress } from "@shared/utils/squash";
import type { Theme } from "@mui/material/styles";
import AddIcon from "@mui/icons-material/Add";
import SpaceDashboardIcon from "@mui/icons-material/SpaceDashboard";
import ContentPasteSearchIcon from "@mui/icons-material/ContentPasteSearch";
import DirectionsWalkIcon from "@mui/icons-material/DirectionsWalk";
import EngineeringIcon from "@mui/icons-material/Engineering";
import FireExtinguisherIcon from "@mui/icons-material/FireExtinguisher";

import { useUserSessionStore } from "@store";
import { useGembaWalkAccess } from "@hooks/useGembaWalkAccess";
import { ROLE_ADMINISTRADOR } from "@shared/constants";
import { canAccessPath, type RouteAccessContext } from "./menu";

// Alto de la barra (sin la zona segura de abajo). El botón central sobresale.
export const BOTTOM_NAV_HEIGHT = 64;

const SAFE_AREA_BOTTOM = "env(safe-area-inset-bottom, 0px)";

const NEW_EVIDENCE_PATH = "/hallazgos/form";

interface NavDestination {
  url: string;
  label: string;
  icon: ReactNode;
}

// Accesos posibles en orden de prioridad: se toman los primeros 3 que el
// usuario puede abrir (misma regla que el menú, `canAccessPath`). Junto con
// "Nuevo hallazgo" quedan como máximo 4.
const DESTINATIONS_BY_PRIORITY: NavDestination[] = [
  { url: "/hallazgos", label: "Hallazgos", icon: <ContentPasteSearchIcon /> },
  { url: "/gemba-walk", label: "Gemba Walk", icon: <DirectionsWalkIcon /> },
  { url: "/epp", label: "EPP", icon: <EngineeringIcon /> },
  {
    url: "/extinguisher-inspection",
    label: "Extintores",
    icon: <FireExtinguisherIcon />,
  },
  { url: "/dashboard", label: "Dashboard", icon: <SpaceDashboardIcon /> },
];

// Orden en pantalla, de izquierda a derecha.
const DISPLAY_ORDER = [
  "/dashboard",
  "/hallazgos",
  "/gemba-walk",
  "/epp",
  "/extinguisher-inspection",
];

const MAX_DESTINATIONS = 3;

export const bottomNavDestinations = (ctx: RouteAccessContext) =>
  DESTINATIONS_BY_PRIORITY.filter((item) => canAccessPath(item.url, ctx))
    .slice(0, MAX_DESTINATIONS)
    .sort((a, b) => DISPLAY_ORDER.indexOf(a.url) - DISPLAY_ORDER.indexOf(b.url));

// Formularios: la barra estorba (y el botón "Nuevo" no aplica).
export const isFormPath = (pathname: string) => /\/form(\/|$)/.test(pathname);

const NON_TEXT_INPUTS = new Set([
  "checkbox",
  "radio",
  "file",
  "button",
  "submit",
  "reset",
  "range",
  "color",
  "image",
]);

const opensKeyboard = (element: Element | null) => {
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable || element instanceof HTMLTextAreaElement) {
    return true;
  }
  return (
    element instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(element.type) && !element.readOnly
  );
};

// Con el teclado abierto la barra se oculta: tapa el campo y deja poco
// espacio. Se detecta por el foco en un campo de texto (abre el teclado en
// celular) o porque el área visible se encogió.
//
// Al cerrarse, la barra no reaparece con un dedo (o botón) aún presionado:
// tocar un botón al pie le pasa el foco en el pointerdown, y la barra que
// volvía en ese instante quedaba bajo el dedo; el pointerup caía en ella
// y el toque se perdía (sin click). Reaparece al soltar.
function useKeyboardOpen() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    let pressed = false;

    const update = () => {
      const shrunk = viewport ? window.innerHeight - viewport.height > 150 : false;
      const open = opensKeyboard(document.activeElement) || shrunk;
      if (!open && pressed) return;
      setIsOpen(open);
    };
    const press = () => {
      pressed = true;
    };
    // Después del click que sigue al pointerup.
    const release = () => {
      pressed = false;
      window.setTimeout(update);
    };

    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("pointerup", release, true);
    document.addEventListener("pointercancel", release, true);
    viewport?.addEventListener("resize", update);
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("pointerup", release, true);
      document.removeEventListener("pointercancel", release, true);
      viewport?.removeEventListener("resize", update);
    };
  }, []);

  return isOpen;
}

function NavItem({ destination, selected }: { destination: NavDestination; selected: boolean }) {
  return (
    <ButtonBase
      component={Link}
      href={destination.url}
      aria-current={selected ? "page" : undefined}
      sx={(theme) => ({
        flex: 1,
        minWidth: 0,
        minHeight: 48,
        height: "100%",
        flexDirection: "column",
        gap: 0.25,
        borderRadius: `${theme.tokens.radius.md}px`,
        color: selected ? theme.palette.text.brand : theme.palette.text.secondary,
        "& .MuiSvgIcon-root": { fontSize: 24 },
      })}
    >
      {destination.icon}
      <Typography
        component="span"
        sx={{
          fontSize: "0.75rem",
          fontWeight: selected ? 700 : 500,
          lineHeight: 1.2,
          maxWidth: "100%",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {destination.label}
      </Typography>
    </ButtonBase>
  );
}

function useRouteAccessContext(): RouteAccessContext {
  const isGembaWalkObserver = useGembaWalkAccess();
  const role = useUserSessionStore((state) => state.role);
  const email = useUserSessionStore((state) => state.email);
  const eppAccess = useUserSessionStore((state) => state.eppAccess ?? false);
  const hdsOnly = useUserSessionStore((state) => state.hdsOnly ?? false);

  return {
    isAdmin: role === ROLE_ADMINISTRADOR,
    email,
    eppAccess,
    hdsOnly,
    isGembaWalkObserver,
  };
}

/**
 * Si la barra se muestra (sin contar el teclado). También la usa el botón
 * "Volver arriba" para quedar por encima de ella.
 */
export function useBottomNavVisible() {
  const isPhone = useMediaQuery((theme: Theme) => theme.breakpoints.down("sm"));
  const pathname = usePathname();
  const userId = useUserSessionStore((state) => state.id);
  const ctx = useRouteAccessContext();

  // Sin "Nuevo hallazgo" (p. ej. el usuario solo-HDS) no hay barra.
  return isPhone && !!userId && canAccessPath(NEW_EVIDENCE_PATH, ctx) && !isFormPath(pathname);
}

// Navegación inferior en celular (A8): accesos de campo según el rol y
// "Nuevo hallazgo" al centro como acción principal. Se oculta en
// formularios y con el teclado abierto; los diálogos (también a pantalla
// completa) quedan por encima y la cubren.
export default function MobileBottomNav() {
  // La que se está abriendo: se marca al instante, no al terminar de cargar.
  const pathname = useTargetPathname();
  const isKeyboardOpen = useKeyboardOpen();
  const ctx = useRouteAccessContext();
  const isVisible = useBottomNavVisible();

  // Sus pantallas se descargan con el teléfono libre: al tocarlas ya están.
  const preloadKey = isVisible
    ? [...bottomNavDestinations(ctx).map((destination) => destination.url), NEW_EVIDENCE_PATH].join(
        " ",
      )
    : "";
  useEffect(() => {
    if (!preloadKey) return;
    const connection = (navigator as Navigator & { connection?: NetworkConnectionLike }).connection;
    if (shouldSkipIdlePreload(connection)) return;
    return preloadWhenIdle(preloadKey.split(" "));
  }, [preloadKey]);

  if (!isVisible) return null;

  const destinations = bottomNavDestinations(ctx);

  const half = Math.ceil(destinations.length / 2);
  const left = destinations.slice(0, half);
  const right = destinations.slice(half);
  const isSelected = (url: string) => pathname === url || pathname.startsWith(`${url}/`);

  return (
    <>
      {/* Reserva el espacio de la barra al final del contenido. */}
      <Box
        aria-hidden
        sx={{
          height: `calc(${BOTTOM_NAV_HEIGHT + 16}px + ${SAFE_AREA_BOTTOM})`,
        }}
      />
      <Paper
        component="nav"
        aria-label="Accesos rápidos"
        elevation={0}
        square
        sx={(theme) => ({
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: theme.zIndex.appBar,
          borderTop: `1px solid ${theme.palette.divider}`,
          pb: SAFE_AREA_BOTTOM,
          // Con el teclado abierto se esconde sin desmontar (sin saltos).
          ...(isKeyboardOpen && { display: "none" }),
        })}
      >
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "1fr 88px 1fr",
            alignItems: "center",
            height: BOTTOM_NAV_HEIGHT,
            px: 1,
          }}
        >
          <Box sx={{ display: "flex", height: "100%", py: 0.5 }}>
            {left.map((destination) => (
              <NavItem
                key={destination.url}
                destination={destination}
                selected={isSelected(destination.url)}
              />
            ))}
          </Box>
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              alignSelf: "end",
              pb: 0.75,
            }}
          >
            <Fab
              component={Link}
              href={NEW_EVIDENCE_PATH}
              color="primary"
              aria-label="Nuevo hallazgo"
              sx={(theme) => ({
                // Sobresale de la barra: se reconoce como la acción principal.
                mt: -3.5,
                width: 60,
                height: 60,
                boxShadow: `0 6px 16px ${alpha(theme.palette.primary.main, 0.45)}`,
                border: `4px solid ${theme.palette.background.paper}`,
                // Se aplasta bajo el dedo: con guantes o al sol, el ripple solo
                // casi no se nota. Al soltar abre el formulario sin esperar.
                ...squashOnPress(
                  theme.transitions.create(["background-color", "box-shadow", "border-color"], {
                    duration: theme.transitions.duration.short,
                  }),
                ),
              })}
            >
              <AddIcon sx={{ fontSize: 30 }} />
            </Fab>
            <Typography
              component="span"
              aria-hidden
              sx={{
                mt: 0.25,
                fontSize: "0.75rem",
                fontWeight: 700,
                color: "text.brand",
                lineHeight: 1.2,
              }}
            >
              Nuevo
            </Typography>
          </Box>
          <Box sx={{ display: "flex", height: "100%", py: 0.5 }}>
            {right.map((destination) => (
              <NavItem
                key={destination.url}
                destination={destination}
                selected={isSelected(destination.url)}
              />
            ))}
          </Box>
        </Box>
      </Paper>
    </>
  );
}
