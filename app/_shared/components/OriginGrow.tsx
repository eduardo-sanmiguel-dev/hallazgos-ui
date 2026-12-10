import { ReactElement, Ref, forwardRef } from "react";

import { Fade } from "@mui/material";
import type { TransitionProps } from "@mui/material/transitions";

import { canAnimateEnter, ENTER_EASING } from "@shared/utils/pageEnter";
import { interrupt, returnDuration } from "@shared/utils/interruptible";
import {
  DIALOG_ORIGIN_ANIMATION_ID,
  DIALOG_START_SCALE,
  dialogOrigin,
  trackTaps,
} from "@shared/utils/tapOrigin";

trackTaps();

const DEFAULT_ENTER_MS = 225;
const DEFAULT_EXIT_MS = 195;

const durationOf = (timeout: TransitionProps["timeout"], phase: "enter" | "exit") => {
  if (typeof timeout === "number") return timeout;
  return timeout?.[phase] ?? (phase === "enter" ? DEFAULT_ENTER_MS : DEFAULT_EXIT_MS);
};

/**
 * Entrada de los diálogos (predeterminada en el tema): el fundido de siempre
 * y, además, crece desde donde se tocó (o desde el centro si no hubo toque
 * reciente); al cerrar se encoge hacia el mismo punto. Con "reducir
 * movimiento", la pestaña oculta o sin duración (shared element), solo el
 * fundido, como antes.
 */
const OriginGrow = forwardRef(function OriginGrow(
  props: TransitionProps & { children: ReactElement },
  ref: Ref<unknown>,
) {
  const { onEnter, onExit, timeout } = props;

  const animate = (node: HTMLElement, phase: "enter" | "exit") => {
    const duration = durationOf(timeout, phase);
    if (!duration || !canAnimateEnter()) return;
    // Cerrado mientras aún crecía (o reabierto mientras se encogía): sigue
    // desde la escala actual, sin saltar a tamaño completo (o al pequeño).
    const running = node
      .getAnimations()
      .find((animation) => animation.id === DIALOG_ORIGIN_ANIMATION_ID);
    const taken = interrupt(running, () => getComputedStyle(node).transform);
    if (phase === "enter" && !taken) node.style.transformOrigin = dialogOrigin() ?? "";
    const grown = { transform: "none" };
    const small = { transform: `scale(${DIALOG_START_SCALE})` };
    const [start, end] = phase === "enter" ? [small, grown] : [grown, small];
    node.animate([taken ? { transform: taken.from } : start, end], {
      id: DIALOG_ORIGIN_ANIMATION_ID,
      duration: returnDuration(taken?.progress, duration),
      easing: ENTER_EASING,
      // Al cerrar se queda pequeño hasta desmontarse (sin rebotar a 1).
      fill: phase === "exit" ? "forwards" : "none",
    });
  };

  return (
    <Fade
      {...props}
      ref={ref}
      onEnter={(node, isAppearing) => {
        animate(node, "enter");
        onEnter?.(node, isAppearing);
      }}
      onExit={(node) => {
        animate(node, "exit");
        onExit?.(node);
      }}
    />
  );
});

export default OriginGrow;
