import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";

import { Skeleton } from "@mui/material";

/** Atributo del marcador: el PDF espera a que no quede ninguno (ver page.tsx). */
export const LAZY_CHART_PENDING = "[data-lazy-chart='pending']";

interface Props {
  children: ReactNode;
  /** Alto reservado mientras no se monta: evita que la página salte. */
  height: number;
  /** Montar ya (p. ej. para exportar el PDF con todas las gráficas). */
  force?: boolean;
}

/**
 * Monta la gráfica cuando se acerca a la pantalla (300 px antes) y ya no la
 * desmonta. Envuelve el contenido en `<Suspense>` para soportar componentes
 * cargados con `React.lazy` manteniendo `data-lazy-chart="pending"` mientras
 * se descarga el chunk (así la exportación a PDF espera a que estén listas).
 */
export default function LazyChart({ children, height, force = false }: Props) {
  const placeholder = useRef<HTMLSpanElement>(null);
  // Sin IntersectionObserver (navegadores muy viejos): se monta de una vez.
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  const mounted = near || force;

  useEffect(() => {
    const element = placeholder.current;
    if (mounted || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "300px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [mounted]);

  if (mounted) {
    return (
      <Suspense
        fallback={
          <Skeleton
            variant="rounded"
            height={height}
            data-lazy-chart="pending"
            aria-label="Cargando gráfica…"
          />
        }
      >
        {children}
      </Suspense>
    );
  }

  return (
    <Skeleton
      ref={placeholder}
      variant="rounded"
      height={height}
      data-lazy-chart="pending"
      aria-label="Cargando gráfica…"
    />
  );
}
