import { describe, expect, test } from "vite-plus/test";

import {
  peekDirection,
  peekKeyframes,
  PHOTO_PEEK_PX,
  shouldPeek,
} from "../../app/features/hallazgos/_lib/photoPeek";
import { cameraPermissionState } from "../../app/_shared/utils/cameraPermission";

// Anticipation: el asomo del visor de fotos y el aviso antes de pedir la cámara.

describe("asomo del visor de fotos", () => {
  const base = { photos: 3, touch: true, reduceMotion: false, seen: false };

  test("solo la primera vez, con varias fotos, en pantalla táctil y con movimiento", () => {
    expect(shouldPeek(base)).toBe(true);
    expect(shouldPeek({ ...base, photos: 1 })).toBe(false);
    expect(shouldPeek({ ...base, touch: false })).toBe(false);
    expect(shouldPeek({ ...base, reduceMotion: true })).toBe(false);
    expect(shouldPeek({ ...base, seen: true })).toBe(false);
  });

  test("hacia la siguiente; en la última, hacia la anterior", () => {
    expect(peekDirection(0, 3)).toBe(-1);
    expect(peekDirection(1, 3)).toBe(-1);
    expect(peekDirection(2, 3)).toBe(1);
  });

  test("sale y regresa a su lugar", () => {
    const frames = peekKeyframes(-1);
    expect(frames[0].transform).toBe("translateX(0)");
    expect(frames[1].transform).toBe(`translateX(-${PHOTO_PEEK_PX}px)`);
    expect(frames.at(-1)!.transform).toBe("translateX(0)");
  });
});

describe("cameraPermissionState", () => {
  test("devuelve el estado que informa el navegador", async () => {
    const permissions = { query: async () => ({ state: "prompt" }) as PermissionStatus };
    expect(await cameraPermissionState(permissions)).toBe("prompt");
  });

  test("sin API de permisos o sin 'camera', no se sabe", async () => {
    expect(await cameraPermissionState(undefined)).toBe("unknown");
    const failing = {
      query: async (): Promise<PermissionStatus> => {
        throw new TypeError("camera");
      },
    };
    expect(await cameraPermissionState(failing)).toBe("unknown");
  });
});
