import type { SharedElements } from "@shared/utils/crossfade";

// Shared element al abrir el detalle de un colaborador del ranking "Fuera de
// rango" (View Transitions): su nombre viaja de la fila al título del
// diálogo; en celular, además, la tarjeta crece hasta ser el diálogo (a
// pantalla completa). Al cerrar, el camino inverso.
//
// Marcado:
// - fila o tarjeta: `data-employee-id`; la tarjeta además
//   `data-shared-container`.
// - nombre, en ella y en el diálogo: `data-shared-element="employee-name"`.
// - diálogo: `data-employee-dialog`.

export const SHARED_EMPLOYEE_NAMES = {
  container: "employee-card",
  name: "employee-name",
} as const;

const NAME_SELECTOR = '[data-shared-element="employee-name"]';

/** La fila o tarjeta visible de un colaborador. */
export const findEmployeeItem = (employeeId: number, root: ParentNode = document) =>
  root.querySelector<HTMLElement>(`[data-employee-id="${employeeId}"]`);

/** Si la fila o tarjeta crece hasta ser el diálogo (solo la tarjeta). */
export const growsIntoDialog = (item: Element | null | undefined) =>
  !!item?.hasAttribute("data-shared-container");

/** Elementos que viajan desde (o hacia) la fila o tarjeta. */
export function employeeItemElements(item: HTMLElement | null | undefined): SharedElements {
  if (!item) return {};
  return {
    [SHARED_EMPLOYEE_NAMES.container]: growsIntoDialog(item) ? item : undefined,
    [SHARED_EMPLOYEE_NAMES.name]: item.querySelector<HTMLElement>(NAME_SELECTOR),
  };
}

/** Los mismos en el diálogo abierto; el papel solo si la tarjeta crece. */
export function employeeDialogElements(
  withContainer: boolean,
  root: ParentNode = document,
): SharedElements {
  const dialog = root.querySelector<HTMLElement>("[data-employee-dialog]");
  if (!dialog) return {};
  return {
    [SHARED_EMPLOYEE_NAMES.container]: withContainer
      ? dialog.querySelector<HTMLElement>(".MuiDialog-paper")
      : undefined,
    [SHARED_EMPLOYEE_NAMES.name]: dialog.querySelector<HTMLElement>(NAME_SELECTOR),
  };
}
