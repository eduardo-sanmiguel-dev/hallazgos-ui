import { ReactNode, useLayoutEffect, useRef } from "react";

import { Box } from "@mui/material";

import { usePathname } from "@shared/navigation";
import {
  canAnimateEnter,
  type EnterCandidate,
  planEnter,
  playEnter,
} from "@shared/utils/pageEnter";

// Tarjetas: los Paper de MUI y el esqueleto a la medida mientras carga
// (BoneSkeleton), que ocupa el lugar de lo que va a llegar. Ya cargado, sus
// tarjetas entran cada una.
const CARD_SELECTOR = ".MuiPaper-root, output > [data-boneyard]";
// Margen tras cambiar de ruta en que las tarjetas que se montan tarde
// también entran animadas.
const WAIT_FOR_CARDS_MS = 800;

const candidates = (root: HTMLElement): EnterCandidate<HTMLElement>[] =>
  Array.from(root.querySelectorAll<HTMLElement>(CARD_SELECTOR)).map((element) => {
    const parentCard = element.parentElement?.closest(CARD_SELECTOR);
    return {
      element,
      top: element.getBoundingClientRect().top,
      nested: !!parentCard && root.contains(parentCard),
    };
  });

/**
 * Contenido de la pantalla: al entrar por el menú (cambio de ruta), sus
 * tarjetas aparecen escalonadas. El título lo anima `PageHeader`.
 */
export default function PageEnter({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);

  // Antes de pintar: la pantalla nueva nunca se ve completa un instante
  // antes de empezar a entrar.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !canAnimateEnter()) return;

    const start = performance.now();
    const animated = new WeakSet<HTMLElement>();
    const cancels: (() => void)[] = [];
    let count = 0;

    // Anima las tarjetas que aún no han entrado, en su turno de la fila.
    const animateNew = () => {
      const fresh = candidates(root).filter(({ element }) => !animated.has(element));
      const plan = planEnter(fresh, window.innerHeight, count, performance.now() - start);
      for (const { element } of plan) animated.add(element);
      count += plan.length;
      if (plan.length) cancels.push(playEnter(plan));
    };
    animateNew();

    // Lo que se monta justo después (la tabla tras los filtros, la pantalla
    // tras revisar el acceso) también entra; pasado el margen, ya no.
    const observer = new MutationObserver(animateNew);
    observer.observe(root, { childList: true, subtree: true });
    const timeout = window.setTimeout(() => observer.disconnect(), WAIT_FOR_CARDS_MS);
    return () => {
      observer.disconnect();
      window.clearTimeout(timeout);
      for (const cancel of cancels) cancel();
    };
  }, [pathname]);

  return (
    <Box ref={rootRef} sx={{ flexGrow: 1 }}>
      {children}
    </Box>
  );
}
