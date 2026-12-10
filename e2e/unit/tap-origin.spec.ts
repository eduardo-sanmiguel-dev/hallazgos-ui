import { afterEach, describe, expect, test } from "vite-plus/test";

import {
  TAP_MAX_AGE_MS,
  dialogOrigin,
  forgetTap,
  recordTap,
} from "../../app/_shared/utils/tapOrigin";

// Origin awareness: el diálogo crece desde el último toque si es reciente;
// si no (teclado, o se abrió solo), desde el centro.

describe("dialogOrigin", () => {
  afterEach(() => forgetTap());

  test("sin toques, desde el centro", () => {
    expect(dialogOrigin(0)).toBeUndefined();
  });

  test("un toque reciente es el origen, en píxeles de la ventana", () => {
    recordTap(120.4, 640.6, 1000);
    expect(dialogOrigin(1000)).toBe("120px 641px");
    expect(dialogOrigin(1000 + TAP_MAX_AGE_MS)).toBe("120px 641px");
  });

  test("un toque viejo no abrió el diálogo: desde el centro", () => {
    recordTap(10, 10, 1000);
    expect(dialogOrigin(1001 + TAP_MAX_AGE_MS)).toBeUndefined();
  });

  test("manda el último toque", () => {
    recordTap(10, 10, 1000);
    recordTap(300, 400, 1100);
    expect(dialogOrigin(1200)).toBe("300px 400px");
  });
});
