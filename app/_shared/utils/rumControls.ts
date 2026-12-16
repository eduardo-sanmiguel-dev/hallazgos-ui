// Sin imports: las pruebas e2e lo usan para revisar el DOM real de la app.

/**
 * Campos de edición de texto: hacer clic dentro para mover el cursor o enfocar
 * no muta el DOM ni dispara peticiones, por lo que no debe contarse como dead
 * click de botón.
 */
export const TEXT_ENTRY_SELECTOR =
  'textarea, input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])';

/**
 * Elementos que cuentan como control en un clic de RUM; un clic fuera de ellos
 * (espacio en blanco de la página o edición dentro de un textarea/input de texto)
 * no se envía. Highcharts pone tabindex="0" en `.highcharts-container` (módulo
 * de accesibilidad): sin excluirlo, tocar el fondo o los ejes de una gráfica
 * contaba como clic en un control ("Interactive chart" sin respuesta).
 */
export const RUM_CONTROL_SELECTOR =
  'button, a, input[type="button"], input[type="submit"], input[type="reset"], input[type="checkbox"], input[type="radio"], input[type="file"], select, label, summary, [role="button"], [role="link"], [role="tab"], [role="option"], [role="combobox"], [role="checkbox"], [role="switch"], [tabindex]:not([tabindex="-1"]):not(.highcharts-container), [data-dd-action-name], [data-rum-action], .highcharts-point, .highcharts-legend-item, .fc-event, .fc-daygrid-day';

/** Ancestro con `cursor` en línea: Highcharts lo pone en el grupo de la serie. */
export const CHART_CURSOR_SELECTOR = '[style*="cursor"]';

/** True si el elemento es un campo de texto interactivo (textarea o input de texto). */
export const isTextEntryElement = (element: Element) => element.matches(TEXT_ENTRY_SELECTOR);

/**
 * Un punto de Highcharts solo es un control si su serie tiene clic: con
 * `cursor: "pointer"` Highcharts se lo pone al grupo de la serie. Las barras
 * de una gráfica sin clic (p. ej. la del detalle de un colaborador en EPP)
 * son decorado. Tampoco cuentan campos de texto interactivos.
 */
export const isClickableControl = (control: Element) => {
  if (isTextEntryElement(control)) return false;
  if (!control.matches(".highcharts-point")) return true;
  const styled = control.closest<HTMLElement | SVGElement>(CHART_CURSOR_SELECTOR);
  return styled?.style.cursor === "pointer";
};
