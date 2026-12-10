// Labour illusion: mientras se arma el informe PDF del dashboard (varios
// segundos) se dice qué se está haciendo, paso por paso. Solo pasos reales: el
// avance de la barra es el de las gráficas ya agregadas al PDF.

export type PdfProgress =
  | { step: "charts" }
  | { step: "drawing" }
  | { step: "preparing" }
  | { step: "adding"; done: number; total: number }
  | { step: "saving" };

/** Un solo aviso que se va actualizando (sonner, por su id). */
export const PDF_PROGRESS_TOAST_ID = "dashboard-pdf-progress";

export const PDF_PROGRESS_TITLE = "Generando informe PDF";

export const pdfProgressLabel = (progress: PdfProgress): string => {
  switch (progress.step) {
    case "charts":
      return "Cargando todas las gráficas…";
    case "drawing":
      return "Esperando a que terminen de dibujarse…";
    case "preparing":
      return "Preparando las gráficas…";
    case "adding":
      return `Agregando gráfica ${Math.min(progress.done + 1, progress.total)} de ${progress.total}…`;
    case "saving":
      return "Descargando informe…";
  }
};

/** Avance (0-100) cuando se conoce; `null` mientras es una espera sin medida. */
export const pdfProgressPercent = (progress: PdfProgress): number | null =>
  progress.step === "adding" && progress.total > 0
    ? Math.round((progress.done / progress.total) * 100)
    : progress.step === "saving"
      ? 100
      : null;
