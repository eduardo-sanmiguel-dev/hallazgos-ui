import { useLayoutEffect, useRef } from "react";

import { ENTER_EASING, canAnimateEnter } from "@shared/utils/pageEnter";
import {
  ITEM_DURATION_MS,
  ITEM_KEYFRAMES,
  LIST_STAGGER_ANIMATION_ID,
  planStagger,
} from "@shared/utils/listStagger";

/**
 * Contenedor de un listado (tbody o ul) cuyos hijos nuevos entran
 * escalonados al cambiar `items` (página, filtro, búsqueda). Los primeros
 * registros no: entran con la pantalla (PageEnter) o tras el esqueleto.
 * Las filas que solo cambian de lugar (ordenar) son las mismas y no se
 * animan. Sin animaciones, con "reducir movimiento" o con la pestaña oculta,
 * aparecen directo.
 */
export function useStaggerNewItems<T extends HTMLElement>(items: readonly unknown[]) {
  const ref = useRef<T>(null);
  const seen = useRef<WeakSet<Element> | null>(null);

  // Antes de pintar: lo nuevo nunca se ve un instante en su lugar final.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const children = Array.from(root.children);
    const known = seen.current;
    if (!known) {
      if (items.length) seen.current = new WeakSet(children);
      return;
    }
    const fresh = children.filter((child) => !known.has(child));
    for (const child of fresh) known.add(child);
    if (!fresh.length || !canAnimateEnter()) return;

    const plan = planStagger(
      fresh.map((element) => {
        const { top, bottom } = element.getBoundingClientRect();
        return { element, top, bottom };
      }),
      window.innerHeight,
    );
    const animations = plan.map(({ element, delay }) =>
      element.animate(ITEM_KEYFRAMES, {
        id: LIST_STAGGER_ANIMATION_ID,
        duration: ITEM_DURATION_MS,
        delay,
        easing: ENTER_EASING,
        // Ocultos mientras esperan su turno; al terminar no queda estilo.
        fill: "backwards",
      }),
    );
    return () => {
      for (const animation of animations) animation.cancel();
    };
  }, [items]);

  return ref;
}
