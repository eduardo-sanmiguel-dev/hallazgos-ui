import { readFileSync } from "node:fs";

import { expect, test } from "vite-plus/test";

import { BONE_BREAKPOINTS, BONE_TARGETS } from "../support/bones";

// Los `*.bones.json` que genera `pnpm bones` (BoneSkeleton): uno por
// pantalla medida, con todos los anchos y huesos dentro del contenedor.

for (const target of BONE_TARGETS) {
  test(`${target.name}: captura completa y válida`, () => {
    const { breakpoints } = JSON.parse(readFileSync(target.file, "utf8")) as {
      breakpoints: Record<
        string,
        { name: string; width: number; height: number; bones: unknown[][] }
      >;
    };

    // Todos los anchos de BONE_BREAKPOINTS: si se agrega uno, hay que medir.
    expect(Object.keys(breakpoints).map(Number)).toEqual([...BONE_BREAKPOINTS]);
    for (const [viewportWidth, capture] of Object.entries(breakpoints)) {
      expect(capture.name).toBe(target.name);
      // El contenido va dentro de la ventana (menos márgenes y menú), salvo
      // lo que se desplaza de lado.
      if (!target.scrollsSideways) expect(capture.width).toBeLessThanOrEqual(Number(viewportWidth));
      expect(capture.height).toBeGreaterThan(0);
      expect(capture.bones.length).toBeGreaterThan(0);
      for (const bone of capture.bones) {
        // [x %, y px, ancho %, alto px, radio]; sin fondos de tarjeta (`c`).
        expect(bone).toHaveLength(5);
        const [x, y, w, h] = bone as number[];
        // A la derecha puede pasarse: una tabla más ancha que la pantalla
        // (se desplaza de lado; boneyard recorta lo que no cabe).
        expect(x).toBeGreaterThanOrEqual(-1);
        expect(y).toBeGreaterThanOrEqual(-1);
        expect(y + h).toBeLessThanOrEqual(capture.height + 1);
        expect(w).toBeGreaterThan(0);
        expect(h).toBeGreaterThan(0);
      }
    }
  });
}
