import { useState } from "react";

// Estado de una foto de evidencia mientras baja (con mala señal en planta
// tarda o falla). Lo comparten las miniaturas del detalle y el visor.

export type PhotoStatus = "loading" | "loaded" | "error";

/** Última foto que terminó de llegar (`ok`) o que falló. */
export interface SettledPhoto {
  src: string;
  ok: boolean;
}

/** Una foto distinta de la última que terminó sigue cargando. */
export const photoStatus = (
  src: string | undefined,
  settled: SettledPhoto | null,
): PhotoStatus | null =>
  !src ? null : settled?.src !== src ? "loading" : settled.ok ? "loaded" : "error";

/**
 * `onLoad`/`onError` van en el `<img>`, que lleva `key={src}`: al cambiar de
 * foto se monta otro y la anterior no queda a la vista mientras llega.
 */
export function usePhotoStatus(src: string | undefined) {
  const [settled, setSettled] = useState<SettledPhoto | null>(null);
  return {
    status: photoStatus(src, settled),
    onLoad: () => src && setSettled({ src, ok: true }),
    onError: () => src && setSettled({ src, ok: false }),
  };
}
