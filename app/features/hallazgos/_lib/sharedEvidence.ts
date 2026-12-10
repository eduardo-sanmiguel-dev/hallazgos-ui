import type { SharedElements } from "@shared/utils/crossfade";

// Shared element al abrir un hallazgo (View Transitions): en celular la
// tarjeta crece hasta ser el detalle (container transform); en la tabla de
// escritorio solo viajan el número y el estatus (una fila es muy delgada para
// crecer a pantalla completa). Al cerrar, el camino inverso.
//
// Marcado:
// - tarjeta o fila: `data-evidence-id`; la tarjeta además
//   `data-shared-container` (la fila no crece).
// - dentro de ella y del detalle: `data-shared-element="title" | "status"`.
// El diálogo nombra los suyos con CSS mientras está abierto (EvidencePreview).

export const SHARED_EVIDENCE_NAMES = {
  container: "evidence-card",
  title: "evidence-title",
  status: "evidence-status",
  /** La miniatura de una foto crece hasta ser el visor (y vuelve al cerrar). */
  photo: "evidence-photo",
} as const;

/** Miniatura de la foto `index` en el detalle (`data-photo-index`). */
export const findPhotoThumb = (index: number, root: ParentNode = document) =>
  root.querySelector<HTMLElement>(`[data-photo-index="${index}"]`);

/** El visor de fotos abierto (`data-photo-viewer`). */
export const findPhotoViewer = (root: ParentNode = document) =>
  root.querySelector<HTMLElement>("[data-photo-viewer]");

/** Elementos que viajan desde la tarjeta o fila (`origin` o su ancestro). */
export function evidenceSharedElements(origin: Element | null | undefined): SharedElements {
  const item = origin?.closest<HTMLElement>("[data-evidence-id]");
  if (!item) return {};
  return {
    [SHARED_EVIDENCE_NAMES.container]: item.hasAttribute("data-shared-container")
      ? item
      : undefined,
    [SHARED_EVIDENCE_NAMES.title]: item.querySelector<HTMLElement>('[data-shared-element="title"]'),
    [SHARED_EVIDENCE_NAMES.status]: item.querySelector<HTMLElement>(
      '[data-shared-element="status"]',
    ),
  };
}

/** La tarjeta o fila visible de un hallazgo (para volver a ella al cerrar). */
export const findEvidenceItem = (id: number, root: ParentNode = document) =>
  root.querySelector<HTMLElement>(`[data-evidence-id="${id}"]`);
