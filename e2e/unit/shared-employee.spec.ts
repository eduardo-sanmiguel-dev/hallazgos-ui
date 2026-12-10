import { describe, expect, test } from "vite-plus/test";

import {
  SHARED_EMPLOYEE_NAMES,
  employeeDialogElements,
  employeeItemElements,
  findEmployeeItem,
  growsIntoDialog,
} from "../../app/features/business-intelligence/epp/_lib/sharedEmployee";
import { findPhotoThumb, findPhotoViewer } from "../../app/features/hallazgos/_lib/sharedEvidence";

// Shared element del detalle de un colaborador (Análisis EPP) y de las fotos
// del hallazgo. Sin DOM: elementos falsos con lo que usa el código.

/** Raíz falsa que anota qué se busca y responde según el selector. */
const fakeRoot = (answers: Record<string, unknown> = {}) => {
  const selectors: string[] = [];
  const root = {
    querySelector: (selector: string) => {
      selectors.push(selector);
      return answers[selector] ?? null;
    },
  } as unknown as ParentNode;
  return { root, selectors };
};

const fakeItem = (card: boolean) => {
  const name = { id: "nombre" } as unknown as HTMLElement;
  const item = {
    hasAttribute: (attribute: string) => card && attribute === "data-shared-container",
    querySelector: () => name,
  } as unknown as HTMLElement;
  return { item, name };
};

describe("Detalle de un colaborador", () => {
  test("en celular la tarjeta crece y viaja el nombre", () => {
    const { item, name } = fakeItem(true);
    expect(growsIntoDialog(item)).toBe(true);
    expect(employeeItemElements(item)).toEqual({
      [SHARED_EMPLOYEE_NAMES.container]: item,
      [SHARED_EMPLOYEE_NAMES.name]: name,
    });
  });

  test("en la tabla la fila no crece: solo viaja el nombre", () => {
    const { item, name } = fakeItem(false);
    expect(growsIntoDialog(item)).toBe(false);
    expect(employeeItemElements(item)).toEqual({
      [SHARED_EMPLOYEE_NAMES.container]: undefined,
      [SHARED_EMPLOYEE_NAMES.name]: name,
    });
  });

  test("sin fila (se filtró), nada viaja", () => {
    expect(employeeItemElements(null)).toEqual({});
    expect(growsIntoDialog(null)).toBe(false);
  });

  test("en el diálogo, el papel solo si la tarjeta crece", () => {
    const paper = { id: "papel" };
    const title = { id: "titulo" };
    const dialog = {
      querySelector: (selector: string) => (selector === ".MuiDialog-paper" ? paper : title),
    };
    const { root } = fakeRoot({ "[data-employee-dialog]": dialog });
    expect(employeeDialogElements(true, root)).toEqual({
      [SHARED_EMPLOYEE_NAMES.container]: paper,
      [SHARED_EMPLOYEE_NAMES.name]: title,
    });
    expect(employeeDialogElements(false, root)).toEqual({
      [SHARED_EMPLOYEE_NAMES.container]: undefined,
      [SHARED_EMPLOYEE_NAMES.name]: title,
    });
    expect(employeeDialogElements(true, fakeRoot().root)).toEqual({});
  });

  test("al cerrar busca la fila o tarjeta del mismo colaborador", () => {
    const { root, selectors } = fakeRoot();
    expect(findEmployeeItem(7, root)).toBeNull();
    expect(selectors).toEqual(['[data-employee-id="7"]']);
  });
});

describe("Fotos del hallazgo", () => {
  test("busca la miniatura por su posición y el visor abierto", () => {
    const { root, selectors } = fakeRoot();
    expect(findPhotoThumb(2, root)).toBeNull();
    expect(findPhotoViewer(root)).toBeNull();
    expect(selectors).toEqual(['[data-photo-index="2"]', "[data-photo-viewer]"]);
  });
});
