import { expect, test } from "vite-plus/test";

import { photoStatus } from "../../app/features/hallazgos/_lib/photoStatus";

// Estado de una foto de evidencia (miniaturas del detalle y visor).

test("sin foto no hay estado", () => {
  expect(photoStatus(undefined, null)).toBeNull();
  expect(photoStatus("", { src: "a.png", ok: true })).toBeNull();
});

test("carga hasta que esa misma foto termina", () => {
  expect(photoStatus("a.png", null)).toBe("loading");
  // Otra foto que ya llegó (la anterior en el visor) no cuenta.
  expect(photoStatus("b.png", { src: "a.png", ok: true })).toBe("loading");
  expect(photoStatus("a.png", { src: "a.png", ok: true })).toBe("loaded");
  expect(photoStatus("a.png", { src: "a.png", ok: false })).toBe("error");
});
