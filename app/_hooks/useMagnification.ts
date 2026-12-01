import { useEffect, type RefObject } from "react";

import { magnificationScale } from "@shared/utils/magnification";

// Escribe la escala de cada ícono en `--magnify` (el CSS la aplica con la
// propiedad `scale`). Sin estado de React: un cuadro por movimiento con
// requestAnimationFrame. Solo con mouse; en pantallas táctiles y con
// "reducir movimiento" no hace nada.
const CAN_MAGNIFY =
  "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";

/** Magnifica los `selector` dentro de `ref` según la distancia vertical al cursor. */
export function useMagnification(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  selector = ".MuiListItemIcon-root",
) {
  useEffect(() => {
    const container = ref.current;
    if (!enabled || !container || !window.matchMedia(CAN_MAGNIFY).matches) return;

    let frame = 0;
    let pointerY: number | null = null;

    const items = () => [...container.querySelectorAll<HTMLElement>(selector)];

    const apply = () => {
      frame = 0;
      const elements = items();
      // Primero se leen todas las posiciones y luego se escribe (sin forzar
      // el layout en cada ícono).
      const centers = elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return rect.top + rect.height / 2;
      });
      elements.forEach((element, index) => {
        const scale = pointerY === null ? 1 : magnificationScale(centers[index] - pointerY);
        if (scale === 1) element.style.removeProperty("--magnify");
        else element.style.setProperty("--magnify", scale.toFixed(3));
      });
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      pointerY = event.clientY;
      schedule();
    };
    const onLeave = () => {
      pointerY = null;
      schedule();
    };

    // Con la rueda el riel se desplaza bajo el cursor quieto: recalcular.
    const onScroll = () => {
      if (pointerY !== null) schedule();
    };

    container.addEventListener("pointermove", onMove);
    container.addEventListener("pointerleave", onLeave);
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("scroll", onScroll, { capture: true });
      if (frame) cancelAnimationFrame(frame);
      for (const element of items()) element.style.removeProperty("--magnify");
    };
  }, [ref, enabled, selector]);
}
