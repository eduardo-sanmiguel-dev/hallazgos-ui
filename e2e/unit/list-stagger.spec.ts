import { describe, expect, test } from "vite-plus/test";

import {
  ITEM_STAGGER_MS,
  MAX_STAGGERED_ITEMS,
  planStagger,
} from "../../app/_shared/utils/listStagger";

// Filas nuevas de un listado: escalonadas, solo las visibles y con tope.

const item = (element: string, top: number, height = 50) => ({
  element,
  top,
  bottom: top + height,
});

describe("planStagger", () => {
  test("escalona en orden con el mismo paso", () => {
    expect(planStagger([item("a", 0), item("b", 50), item("c", 100)], 800)).toEqual([
      { element: "a", delay: 0 },
      { element: "b", delay: ITEM_STAGGER_MS },
      { element: "c", delay: 2 * ITEM_STAGGER_MS },
    ]);
  });

  test("deja fuera lo que no se ve: abajo, arriba o plegado (alto 0)", () => {
    const plan = planStagger(
      [item("arriba", -100), item("visible", 10), item("plegado", 60, 0), item("abajo", 900)],
      800,
    );
    expect(plan).toEqual([{ element: "visible", delay: 0 }]);
  });

  test("anima como mucho el tope; el resto aparece sin esperar", () => {
    const many = Array.from({ length: 25 }, (_, index) => item(`f${index}`, index * 20, 20));
    const plan = planStagger(many, 800);
    expect(plan).toHaveLength(MAX_STAGGERED_ITEMS);
    expect(plan.at(-1)?.delay).toBe((MAX_STAGGERED_ITEMS - 1) * ITEM_STAGGER_MS);
  });

  test("sin elementos nuevos no hay nada que animar", () => {
    expect(planStagger([], 800)).toEqual([]);
  });
});
