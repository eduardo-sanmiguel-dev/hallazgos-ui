import { describe, expect, test } from "vite-plus/test";

import { ENDING_DURATION_MS, endings } from "../../app/_shared/utils/endings";

// Peak-end rule: cada final dice qué se guardó (con su número) y qué sigue.

describe("Finales de los flujos", () => {
  test("hallazgo registrado: número y aviso por correo a su planta", () => {
    expect(endings.evidenceCreated(4375, "Planta Toluca")).toEqual({
      title: "Hallazgo #4375 registrado",
      detail: "Los responsables de Planta Toluca recibirán un correo.",
    });
    expect(endings.evidenceCreated(1).detail).toBe(
      "Los responsables de la planta recibirán un correo.",
    );
  });

  test("un reintento ya procesado dice que no se guardó dos veces", () => {
    for (const ending of [
      endings.evidenceCreated(5, "P", true),
      endings.evidenceStarted(5, true),
      endings.evidenceClosed(5, true),
    ]) {
      expect(ending).toEqual({
        title: "Hallazgo #5 ya estaba registrado",
        detail: "No se guardó dos veces.",
      });
    }
    expect(endings.walkRegistered(7, { compliant: 1, nonCompliant: 0 }, true).title).toBe(
      "Recorrido #7 ya estaba registrado",
    );
    expect(endings.icsCreated(8, true).title).toBe("ICS #8 ya estaba registrado");
  });

  test("en progreso y cerrado", () => {
    expect(endings.evidenceStarted(9)).toEqual({
      title: "Hallazgo #9 en progreso",
      detail: "Ciérralo con su solución cuando quede atendido.",
    });
    expect(endings.evidenceClosed(9)).toEqual({
      title: "Hallazgo #9 cerrado",
      detail: "Quedó registrado con su solución.",
    });
  });

  test("cancelar dice que sigue en la lista (no que se eliminó)", () => {
    expect(endings.evidenceCancelled(12)).toEqual({
      title: "Hallazgo #12 cancelado",
      detail: "Sigue en la lista con estatus Cancelado.",
    });
  });

  test("lo que queda tras cerrar, en singular, plural y cero", () => {
    expect(endings.openAfterClose(0)).toBe("Ya no tienes hallazgos abiertos a tu cargo.");
    expect(endings.openAfterClose(1)).toBe("Te queda 1 hallazgo abierto a tu cargo.");
    expect(endings.openAfterClose(12)).toBe("Te quedan 12 hallazgos abiertos a tu cargo.");
  });

  test("recorrido, ICS, inspección y EPP", () => {
    expect(endings.walkRegistered(812, { compliant: 10, nonCompliant: 2 })).toEqual({
      title: "Recorrido #812 registrado",
      detail: "12 conceptos: 10 C · 2 NC.",
    });
    expect(endings.walkRegistered(1, { compliant: 1, nonCompliant: 0 }).detail).toBe(
      "1 concepto: 1 C · 0 NC.",
    );
    expect(endings.icsCreated(3)).toEqual({
      title: "ICS #3 registrado",
      detail: "Ya aparece en la lista de ICS.",
    });
    expect(endings.inspectionSaved(4, 1, true)).toEqual({
      title: "Inspección #4 registrada",
      detail: "1 equipo evaluado.",
    });
    expect(endings.inspectionSaved(4, 3, false)).toEqual({
      title: "Inspección #4 actualizada",
      detail: "3 equipos evaluados en total.",
    });
    expect(endings.eppDelivered(1, 1).detail).toBe("1 equipo, 1 pieza en total.");
    expect(endings.eppDelivered(2, 5)).toEqual({
      title: "Entrega de EPP registrada",
      detail: "2 equipos, 5 piezas en total.",
    });
  });

  test("todos duran lo mismo a la vista", () => {
    expect(ENDING_DURATION_MS).toBe(7000);
  });
});
