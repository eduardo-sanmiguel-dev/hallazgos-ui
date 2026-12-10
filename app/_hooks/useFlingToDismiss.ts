import { useEffect, useRef } from "react";

import {
  dragOpacity,
  exitDuration,
  FLING_ANIMATION_ID,
  gestureAxis,
  releaseVelocity,
  returnDurationFor,
  shouldDismiss,
  type Sample,
} from "@shared/utils/fling";
import { ENTER_EASING } from "@shared/utils/pageEnter";

// Sale a la velocidad del gesto y frena al final (sin arrancar de cero).
const EXIT_EASING = "cubic-bezier(0.3, 0.7, 0.4, 1)";
const MAX_SAMPLES = 20;

const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const translate = (y: number) => (y ? `translateY(${y}px)` : "none");
const shade = (opacity: number) => `rgba(0, 0, 0, ${opacity})`;

/**
 * Fling to dismiss: arrastrar `target` en vertical con el dedo lo mueve y
 * aclara `backdrop`; soltado con impulso (o lejos) sale en esa dirección a
 * la velocidad del gesto y llama a `onDismiss`; si no, regresa. Lo
 * horizontal se deja al navegador (`target` lleva `touch-action: pan-x`).
 * Solo toque y lápiz: con mouse están la X y Esc. Con "reducir movimiento"
 * no se mueve nada: el mismo gesto cierra sin animar.
 */
export function useFlingToDismiss(
  target: HTMLElement | null,
  { backdrop, onDismiss }: { backdrop: () => HTMLElement | null; onDismiss: () => void },
) {
  const latest = useRef({ backdrop, onDismiss });
  useEffect(() => {
    latest.current = { backdrop, onDismiss };
  });

  useEffect(() => {
    if (!target) return;
    let pointer: number | null = null;
    let start = { x: 0, y: 0 };
    let axis: "x" | "y" | null = null;
    let samples: Sample[] = [];
    let dy = 0;
    let leaving = false;

    const size = () => target.clientHeight || window.innerHeight;
    const paint = (y: number) => {
      if (prefersReducedMotion()) return;
      target.style.transform = y ? translate(y) : "";
      const shadeOf = latest.current.backdrop();
      if (shadeOf) shadeOf.style.backgroundColor = y ? shade(dragOpacity(y, size())) : "";
    };
    const running = () =>
      [target, latest.current.backdrop()].flatMap(
        (element) => element?.getAnimations().filter(({ id }) => id === FLING_ANIMATION_ID) ?? [],
      );

    const dismiss = (velocity: number) => {
      const from = dy;
      if (prefersReducedMotion()) {
        latest.current.onDismiss();
        return;
      }
      leaving = true;
      const to = (Math.sign(from) || Math.sign(velocity) || 1) * size();
      const duration = exitDuration(to - from, velocity);
      const options = {
        id: FLING_ANIMATION_ID,
        duration,
        easing: EXIT_EASING,
        fill: "forwards" as const,
      };
      const exit = target.animate(
        [{ transform: translate(from) }, { transform: translate(to) }],
        options,
      );
      latest.current
        .backdrop()
        ?.animate(
          [{ backgroundColor: shade(dragOpacity(from, size())) }, { backgroundColor: shade(0) }],
          options,
        );
      exit.onfinish = () => latest.current.onDismiss();
    };

    const restore = () => {
      const from = dy;
      dy = 0;
      paint(0);
      if (!from || prefersReducedMotion()) return;
      const options = {
        id: FLING_ANIMATION_ID,
        duration: returnDurationFor(from),
        easing: ENTER_EASING,
      };
      target.animate([{ transform: translate(from) }, { transform: "none" }], options);
      latest.current
        .backdrop()
        ?.animate(
          [{ backgroundColor: shade(dragOpacity(from, size())) }, { backgroundColor: shade(1) }],
          options,
        );
    };

    const onDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" || !event.isPrimary || leaving) return;
      // Si se toma mientras regresa, parte de su lugar.
      running().forEach((animation) => animation.finish());
      pointer = event.pointerId;
      start = { x: event.clientX, y: event.clientY };
      axis = null;
      dy = 0;
      samples = [{ t: event.timeStamp, y: event.clientY }];
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      const moved = event.clientY - start.y;
      if (axis === null) {
        axis = gestureAxis(event.clientX - start.x, moved);
        if (axis === null) return;
        if (axis === "x") {
          pointer = null;
          return;
        }
      }
      dy = moved;
      samples.push({ t: event.timeStamp, y: event.clientY });
      if (samples.length > MAX_SAMPLES) samples.shift();
      paint(dy);
    };

    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      pointer = null;
      if (axis !== "y") return;
      samples.push({ t: event.timeStamp, y: event.clientY });
      const velocity = releaseVelocity(samples);
      if (shouldDismiss(dy, velocity, size())) dismiss(velocity);
      else restore();
    };

    const onCancel = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      pointer = null;
      if (axis === "y") restore();
    };

    target.addEventListener("pointerdown", onDown);
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
    target.addEventListener("pointercancel", onCancel);
    return () => {
      target.removeEventListener("pointerdown", onDown);
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointercancel", onCancel);
    };
  }, [target]);
}
