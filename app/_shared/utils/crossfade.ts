import { flushSync } from "react-dom";

// Crossfade al cambiar de pestaña: antes el panel nuevo aparecía de golpe.
// Usa View Transitions: el navegador fotografía la vista actual, aplica el
// cambio y funde la foto con la vista nueva (no dibuja dos veces las
// gráficas). Sin soporte, con "reducir movimiento" o con la pestaña oculta,
// el cambio es inmediato como antes.

type ViewTransitionDocument = Pick<Document, "visibilityState"> & {
  startViewTransition?: (update: () => void) => {
    ready: Promise<unknown>;
    finished?: Promise<unknown>;
  };
};

interface CrossfadeEnv {
  document?: ViewTransitionDocument;
  prefersReducedMotion?: () => boolean;
}

const systemPrefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const currentDocument = () => (typeof document === "undefined" ? undefined : document);

/** Si el navegador puede (y conviene) hacer el crossfade ahora. */
export function canCrossfade({
  document: doc = currentDocument(),
  prefersReducedMotion = systemPrefersReducedMotion,
}: CrossfadeEnv = {}): boolean {
  return (
    typeof doc?.startViewTransition === "function" &&
    doc.visibilityState !== "hidden" &&
    !prefersReducedMotion()
  );
}

/** Nombre de transición → elemento que lo lleva (sin elemento, se omite). */
export type SharedElements = Record<string, HTMLElement | null | undefined>;

const nameElements = (elements: SharedElements) =>
  Object.entries(elements).flatMap(([name, element]) => {
    if (!element) return [];
    element.style.viewTransitionName = name;
    return [element];
  });

const clearNames = (elements: HTMLElement[]) => {
  for (const element of elements) element.style.viewTransitionName = "";
};

/**
 * Shared element: los elementos con el mismo nombre antes y después del
 * cambio "viajan" de un lugar a otro (p. ej. una tarjeta que crece hasta ser
 * el detalle). `from` se nombra solo para la foto de antes; `to` (si se da)
 * se busca y nombra tras el cambio, y se limpia al terminar. Un nombre debe
 * estar en un solo elemento a la vez o el navegador cancela la transición.
 * Devuelve si hubo transición; sin ella, solo aplica `update`.
 */
export function sharedElementTransition(
  {
    from = {},
    update,
    to,
  }: { from?: SharedElements; update: () => void; to?: () => SharedElements },
  env: CrossfadeEnv = {},
): boolean {
  const doc = env.document ?? currentDocument();
  if (!doc?.startViewTransition || !canCrossfade({ ...env, document: doc })) {
    update();
    return false;
  }
  const before = nameElements(from);
  let after: HTMLElement[] = [];
  const transition = doc.startViewTransition(() => {
    clearNames(before);
    flushSync(update);
    after = nameElements(to?.() ?? {});
  });
  transition.ready.catch(() => {});
  // `finished` solo se rechaza si falla el cambio (ese error ya se reporta).
  transition.finished?.then(
    () => clearNames(after),
    () => clearNames(after),
  );
  return true;
}

/** Aplica `update` (un cambio de estado de React) con un crossfade si se puede. */
export function crossfade(update: () => void, env: CrossfadeEnv = {}) {
  const doc = env.document ?? currentDocument();
  if (!doc?.startViewTransition || !canCrossfade({ ...env, document: doc })) {
    update();
    return;
  }
  // flushSync: la vista nueva debe estar en el DOM cuando el navegador la
  // fotografía al terminar el callback.
  const transition = doc.startViewTransition(() => flushSync(update));
  // Si otro cambio interrumpe la transición, `ready` se rechaza: el estado
  // ya se aplicó y no es un error (no debe llegar a RUM).
  transition.ready.catch(() => {});
}
