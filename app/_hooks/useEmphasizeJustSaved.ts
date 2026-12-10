import { type Key, useEffect } from "react";

import { useTheme } from "@mui/material/styles";
import { alpha } from "@mui/material/styles";

import { emphasize, highlightChange } from "@shared/utils/emphasize";
import { clearJustSaved, pendingJustSaved, peekJustSaved } from "@shared/utils/justSaved";
import { LIST_STAGGER_ANIMATION_ID } from "@shared/utils/listStagger";
import { PAGE_ENTER_ANIMATION_ID } from "@shared/utils/pageEnter";

/** Fila o tarjeta de un registro en las listas (ResponsiveTable). */
export const findRowByKey = (id: string, root: ParentNode = document) =>
  root.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(id)}"]`);

const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Lo lleva a la vista si quedó fuera (arriba o abajo). */
const bringIntoView = (element: HTMLElement) => {
  const { top, bottom } = element.getBoundingClientRect();
  if (top >= 0 && bottom <= window.innerHeight) return;
  element.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
};

interface Options {
  /** Encuentra la fila o tarjeta de un id (por omisión, `data-row-key`). */
  find?: (id: string) => HTMLElement | null;
  /** Falso mientras la lista se consulta: aún muestra los datos de antes. */
  ready?: boolean;
  /**
   * Lo actualizado ya no está en la lista (salió de los filtros). Solo para
   * cambios hechos desde la misma lista: al volver de un formulario, una
   * página distinta no significa que haya salido.
   */
  onMissing?: (ids: string[]) => void;
}

/**
 * Al mostrar la lista `list`, enfatiza lo recién guardado para ella
 * (markJustSaved): lo creado con "pop", lo editado con un destello; si quedó
 * fuera de la vista, se lleva a ella. Espera a que termine la entrada de la
 * pantalla y de las filas: dos animaciones juntas no se distinguen.
 */
export function useEmphasizeJustSaved(
  list: string,
  keys: readonly Key[],
  { find = findRowByKey, ready = true, onMissing }: Options = {},
) {
  const theme = useTheme();
  const created = alpha(theme.palette.success.main, 0.28);
  const updated = alpha(theme.palette.primary.main, 0.24);

  useEffect(() => {
    if (!ready) return;
    const saved = peekJustSaved(list, keys);
    if (!saved) {
      const missing = pendingJustSaved(list);
      if (missing?.kind === "updated" && onMissing) {
        clearJustSaved();
        onMissing(missing.ids);
      }
      return;
    }
    let cancelled = false;
    // Un cuadro después: la entrada de las filas se arranca en un efecto
    // de la página, que corre después que este.
    const frame = requestAnimationFrame(() => {
      const entering = document
        .getAnimations()
        .filter(
          (animation) =>
            animation.id === PAGE_ENTER_ANIMATION_ID || animation.id === LIST_STAGGER_ANIMATION_ID,
        );
      void Promise.allSettled(entering.map((animation) => animation.finished)).then(() => {
        // Con flecha: `.map(find)` le pasaría el índice como `root`.
        const items = saved.ids.map((id) => find(id)).filter((item): item is HTMLElement => !!item);
        if (cancelled || !items.length) return;
        // Se consume al enfatizar (no antes): en desarrollo, StrictMode corre
        // el efecto dos veces y cancela el primero.
        clearJustSaved();
        bringIntoView(items[0]);
        for (const item of items) {
          if (saved.kind === "created") emphasize(item, created);
          else highlightChange(item, updated);
        }
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
    // `keys` cambia de identidad en cada render: lo que importa es su contenido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, keys.join(","), ready, created, updated]);
}
