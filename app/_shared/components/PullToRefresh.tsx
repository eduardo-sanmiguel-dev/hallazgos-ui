import { ReactNode, useEffect, useRef, useState } from "react";

import { Box } from "@mui/material";
import { CircularProgress } from "@mui/material";
import { Typography } from "@mui/material";
import { useMediaQuery } from "@mui/material";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";

import { ENTER_EASING } from "@shared/utils/pageEnter";
import {
  PULL_HOLD_PX,
  PULL_LABELS,
  PULL_RETURN_MS,
  PULL_THRESHOLD_PX,
  pullIntent,
  pullPhase,
  rubberBand,
} from "@shared/utils/pullToRefresh";

/** Si un jalón no llega a iniciar la consulta, el aviso no se queda abajo. */
const START_TIMEOUT_MS = 1500;

type Pending = "none" | "waiting" | "refreshing";

interface Props {
  /** Lo mismo que el botón "Actualizar". */
  onRefresh: () => void;
  /** La consulta está en curso (el aviso se queda hasta que termine). */
  refreshing: boolean;
  children: ReactNode;
}

// Jalar para actualizar (pantallas táctiles). Instalada como app no existe
// el gesto del navegador, y en el navegador recarga la página completa (lento
// con mala señal). Aquí solo se vuelve a pedir la lista. Con "reducir
// movimiento" el contenido no baja: solo aparece el aviso.
export default function PullToRefresh({ onRefresh, refreshing, children }: Props) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState<Pending>("none");
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");

  // La consulta que pidió el jalón empezó y luego terminó.
  if (pending === "waiting" && refreshing) setPending("refreshing");
  if (pending === "refreshing" && !refreshing) setPending("none");

  useEffect(() => {
    if (pending !== "waiting") return;
    const timer = window.setTimeout(() => setPending("none"), START_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [pending]);

  // Los listeners de toque se registran una vez: leen lo vigente de aquí.
  const latest = useRef({ onRefresh, busy: false });
  useEffect(() => {
    latest.current = { onRefresh, busy: pending !== "none" || refreshing };
  });

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    // El que se desplaza es el <main> del layout.
    const scroller = root.closest("main") ?? document.scrollingElement;
    let start: { x: number; y: number } | null = null;
    let intent: boolean | null = null;
    let distance = 0;

    const onStart = (event: TouchEvent) => {
      start = null;
      if (event.touches.length !== 1 || latest.current.busy) return;
      // Solo arriba del todo; si no, es desplazarse normal.
      if ((scroller?.scrollTop ?? 0) > 0) return;
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
      intent = null;
      distance = 0;
    };

    const onMove = (event: TouchEvent) => {
      if (!start) return;
      const touch = event.touches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (intent === null) {
        intent = pullIntent(dx, dy);
        if (intent === null) return;
        if (!intent) {
          start = null;
          return;
        }
        setDragging(true);
      }
      // Sin el gesto del navegador (recargar toda la página).
      if (event.cancelable) event.preventDefault();
      distance = rubberBand(dy);
      setOffset(distance);
    };

    const finish = (refresh: boolean) => {
      const wasPulling = start && intent;
      start = null;
      if (!wasPulling) return;
      setDragging(false);
      setOffset(0);
      if (refresh && distance >= PULL_THRESHOLD_PX) {
        setPending("waiting");
        latest.current.onRefresh();
      }
    };
    const onEnd = () => finish(true);
    const onCancel = () => finish(false);

    root.addEventListener("touchstart", onStart, { passive: true });
    root.addEventListener("touchmove", onMove, { passive: false });
    root.addEventListener("touchend", onEnd);
    root.addEventListener("touchcancel", onCancel);
    return () => {
      root.removeEventListener("touchstart", onStart);
      root.removeEventListener("touchmove", onMove);
      root.removeEventListener("touchend", onEnd);
      root.removeEventListener("touchcancel", onCancel);
    };
  }, []);

  const held = pending !== "none";
  const shown = dragging ? offset : held ? PULL_HOLD_PX : 0;
  const phase = pullPhase(dragging ? offset : 0, held);
  const transition = (property: string) =>
    dragging ? "none" : `${property} ${PULL_RETURN_MS}ms ${ENTER_EASING}`;

  return (
    <Box ref={rootRef} data-pull-to-refresh sx={{ position: "relative" }}>
      <Box
        data-pull-content
        sx={{
          // Sin transform en reposo: no cambia nada de lo que hay dentro.
          transform: !reduceMotion && shown > 0 ? `translateY(${shown}px)` : undefined,
          transition: transition("transform"),
        }}
      >
        {children}
      </Box>
      <Box
        component="output"
        aria-live="polite"
        data-pull-indicator={phase}
        sx={{
          position: "absolute",
          top: 0,
          left: "50%",
          zIndex: 1,
          display: "flex",
          alignItems: "center",
          gap: 1,
          px: 2,
          py: 1,
          borderRadius: 999,
          color: "text.secondary",
          backgroundColor: "background.paper",
          boxShadow: 2,
          pointerEvents: "none",
          whiteSpace: "nowrap",
          // Baja con el contenido, en el hueco que este deja arriba.
          transform: `translate(-50%, ${reduceMotion ? 0 : Math.max(shown - PULL_HOLD_PX, -PULL_HOLD_PX)}px)`,
          opacity: phase === "idle" ? 0 : reduceMotion ? 1 : Math.min(1, shown / PULL_THRESHOLD_PX),
          transition: dragging ? "none" : `${transition("transform")}, ${transition("opacity")}`,
        }}
      >
        {phase === "refreshing" ? (
          <CircularProgress size={18} color="inherit" aria-hidden />
        ) : (
          <ArrowDownwardIcon
            fontSize="small"
            aria-hidden
            sx={{
              // Pasando el umbral la flecha gira: soltar ya actualiza.
              transform: phase === "release" ? "rotate(180deg)" : "none",
              transition: "transform 150ms ease-out",
            }}
          />
        )}
        <Typography variant="body2" component="span">
          {PULL_LABELS[phase]}
        </Typography>
      </Box>
    </Box>
  );
}
