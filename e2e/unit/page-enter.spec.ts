import { describe, expect, test } from "vite-plus/test";

import {
  canAnimateEnter,
  CARD_DURATION_MS,
  CARD_KEYFRAMES,
  CARD_STAGGER_MS,
  MAX_ANIMATED_CARDS,
  PAGE_ENTER_ANIMATION_ID,
  planEnter,
  playEnter,
  splitTitle,
  titleCharStep,
  scrollBehavior,
} from "../../app/_shared/utils/pageEnter";

// Entrada de una pantalla al navegar: título letra por letra y tarjetas
// escalonadas, y los casos en que no se anima.

const card = (element: string, top: number, nested = false) => ({ element, top, nested });

describe("Título letra por letra", () => {
  test("separa palabras y letras, sin espacios sobrantes", () => {
    expect(splitTitle("  Nuevo   hallazgo ")).toEqual([
      ["N", "u", "e", "v", "o"],
      ["h", "a", "l", "l", "a", "z", "g", "o"],
    ]);
  });

  test("respeta letras acentuadas y emojis como una sola letra", () => {
    expect(splitTitle("Diseño 🦺")).toEqual([["D", "i", "s", "e", "ñ", "o"], ["🦺"]]);
  });

  test("un título vacío no tiene letras", () => {
    expect(splitTitle("")).toEqual([]);
  });

  test("los títulos largos aceleran para durar lo mismo", () => {
    expect(titleCharStep(0)).toBe(0);
    expect(titleCharStep(1)).toBe(0);
    expect(titleCharStep(10)).toBe(22);
    // 61 letras: la última empieza a los 420 ms, no a los 1320 ms.
    expect(titleCharStep(61) * 60).toBeCloseTo(420);
  });
});

describe("Tarjetas escalonadas", () => {
  test("anima solo las de primer nivel visibles, en orden y escalonadas", () => {
    const plan = planEnter(
      [
        card("filtros", 120),
        card("tabla-dentro", 200, true),
        card("tabla", 300),
        card("abajo", 900),
      ],
      800,
    );
    expect(plan).toEqual([
      { element: "filtros", delay: 0 },
      { element: "tabla", delay: CARD_STAGGER_MS },
    ]);
  });

  test("con muchas tarjetas, anima solo las primeras", () => {
    const many = Array.from({ length: 30 }, (_, index) => card(`k${index}`, index));
    const plan = planEnter(many, 800);
    expect(plan).toHaveLength(MAX_ANIMATED_CARDS);
    expect(plan.at(-1)?.delay).toBe((MAX_ANIMATED_CARDS - 1) * CARD_STAGGER_MS);
  });

  test("sin tarjetas visibles no anima nada", () => {
    expect(planEnter([card("abajo", 900)], 800)).toEqual([]);
  });

  test("continúa el escalonado desde un índice", () => {
    expect(planEnter([card("a", 0)], 800, 3)).toEqual([
      { element: "a", delay: 3 * CARD_STAGGER_MS },
    ]);
    expect(planEnter([card("a", 0)], 800, MAX_ANIMATED_CARDS)).toEqual([]);
  });

  test("las que llegan tarde cuentan su turno desde el cambio de pantalla", () => {
    // Tercera de la fila (turno a los 140 ms) que llega a los 100 ms: espera 40.
    expect(planEnter([card("tabla", 300)], 800, 2, 100)).toEqual([{ element: "tabla", delay: 40 }]);
    // Si su turno ya pasó, entra de inmediato.
    expect(planEnter([card("tabla", 300)], 800, 2, 500)).toEqual([{ element: "tabla", delay: 0 }]);
  });

  test("anima cada tarjeta sin dejar estilos al terminar y se puede cancelar", () => {
    const calls: { keyframes: unknown; options: unknown }[] = [];
    let cancelled = 0;
    const element = {
      animate: (keyframes: unknown, options: unknown) => {
        calls.push({ keyframes, options });
        return { cancel: () => cancelled++ } as unknown as Animation;
      },
    };
    const cancel = playEnter([
      { element, delay: 0 },
      { element, delay: CARD_STAGGER_MS },
    ]);
    expect(calls).toEqual([
      {
        keyframes: CARD_KEYFRAMES,
        options: expect.objectContaining({
          id: PAGE_ENTER_ANIMATION_ID,
          duration: CARD_DURATION_MS,
          delay: 0,
          fill: "backwards",
        }),
      },
      {
        keyframes: CARD_KEYFRAMES,
        options: expect.objectContaining({ delay: CARD_STAGGER_MS, fill: "backwards" }),
      },
    ]);
    cancel();
    expect(cancelled).toBe(2);
  });
});

describe("Cuándo no se anima", () => {
  const visible = { visibilityState: "visible" as const };

  test("con la pestaña visible y sin 'reducir movimiento', se anima", () => {
    expect(canAnimateEnter({ document: visible, prefersReducedMotion: () => false })).toBe(true);
  });

  test("con 'reducir movimiento', no", () => {
    expect(canAnimateEnter({ document: visible, prefersReducedMotion: () => true })).toBe(false);
  });

  test("con la pestaña oculta, no", () => {
    expect(
      canAnimateEnter({
        document: { visibilityState: "hidden" },
        prefersReducedMotion: () => false,
      }),
    ).toBe(false);
  });

  test("fuera del navegador (sin document ni matchMedia), no", () => {
    expect(canAnimateEnter({ prefersReducedMotion: () => false })).toBe(false);
    expect(canAnimateEnter({ document: visible })).toBe(true);
  });
});

describe("Desplazamiento", () => {
  test("suave, salvo con 'reducir movimiento' (instantáneo)", () => {
    expect(scrollBehavior(() => false)).toBe("smooth");
    expect(scrollBehavior(() => true)).toBe("auto");
  });
});
