import { createContext, ReactNode, useContext, useLayoutEffect, useRef, useState } from "react";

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

// En la carga inicial de la pestaña no se oculta ni anima el contenido para no
// penalizar el LCP; las animaciones de entrada aplican al navegar entre rutas.
const PageEnterAnimationContext = createContext(false);

export const usePageEnterAnimation = () => useContext(PageEnterAnimationContext);

const hasCardMutations = (mutations: MutationRecord[]) => {
  for (const mutation of mutations) {
    for (const node of mutation.addedNodes) {
      if (!(node instanceof HTMLElement)) continue;
      if (node.matches(CARD_SELECTOR) || node.querySelector(CARD_SELECTOR)) return true;
    }
  }
  return false;
};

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
 * Contenido de la pantalla: al navegar por el menú (cambio de ruta), sus
 * tarjetas aparecen escalonadas. En la primera carga de la pestaña se pinta
 * sin retraso ni opacidad 0 para proteger el LCP.
 */
export default function PageEnter({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const [previousPathname, setPreviousPathname] = useState(pathname);
  const [animateRoute, setAnimateRoute] = useState(false);

  if (previousPathname !== pathname) {
    setPreviousPathname(pathname);
    if (!animateRoute) setAnimateRoute(true);
  }

  // Antes de pintar: la pantalla nueva nunca se ve completa un instante
  // antes de empezar a entrar. Solo tras un cambio de ruta SPA.
  useLayoutEffect(() => {
    if (!animateRoute) return;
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
    // tras revisar el acceso) también entra, solo si las mutaciones agregaron
    // tarjetas (evita forced reflows repetidos). Sin esperar un cuadro: el
    // observador ya agrupa las mutaciones, y quien espera la entrada (el
    // énfasis de lo recién guardado, los dígitos de los KPI) la busca un
    // cuadro después de montar; diferida, ya no la encontraba corriendo.
    const observer = new MutationObserver((mutations) => {
      if (hasCardMutations(mutations)) animateNew();
    });
    observer.observe(root, { childList: true, subtree: true });
    const timeout = window.setTimeout(() => observer.disconnect(), WAIT_FOR_CARDS_MS);
    return () => {
      observer.disconnect();
      window.clearTimeout(timeout);
      for (const cancel of cancels) cancel();
    };
  }, [animateRoute, pathname]);

  return (
    <PageEnterAnimationContext.Provider value={animateRoute}>
      <Box ref={rootRef} sx={{ flexGrow: 1 }}>
        {children}
      </Box>
    </PageEnterAnimationContext.Provider>
  );
}
