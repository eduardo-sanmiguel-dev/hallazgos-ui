import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import {
  announceSessionChange,
  listenSessionChanges,
  SESSION_CHANNEL,
} from "../../app/_shared/utils/sessionSync";

// Aviso entre pestañas al iniciar o cerrar sesión (BroadcastChannel real de
// Node: dos instancias del mismo canal se comunican como dos pestañas).

const stops: Array<() => void> = [];
afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  vi.unstubAllGlobals();
});

// Otra pestaña: avisa con un id distinto al de esta.
const OTHER_TAB = "otra-pestana";

describe("Sesión entre pestañas", () => {
  test("la pestaña que avisa no se recarga a sí misma", async () => {
    const own = vi.fn();
    const control = vi.fn();
    stops.push(listenSessionChanges(own));
    stops.push(listenSessionChanges(control, undefined, "tercera-pestana"));

    announceSessionChange();

    await vi.waitFor(() => expect(control).toHaveBeenCalledTimes(1));
    expect(own).not.toHaveBeenCalled();
  });

  test("las demás pestañas reciben el aviso", async () => {
    const onChange = vi.fn();
    stops.push(listenSessionChanges(onChange));

    announceSessionChange(undefined, OTHER_TAB);

    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
  });

  test("ignora otros mensajes del canal", async () => {
    const onChange = vi.fn();
    stops.push(listenSessionChanges(onChange));
    const other = new BroadcastChannel(SESSION_CHANNEL);
    other.postMessage({ type: "otro" });
    other.postMessage(null);
    other.close();
    // Control: un aviso real sí llega, así que los anteriores ya se procesaron.
    announceSessionChange(undefined, OTHER_TAB);

    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
  });

  test("al dejar de escuchar no se recarga", async () => {
    const onChange = vi.fn();
    listenSessionChanges(onChange)();
    const control = vi.fn();
    stops.push(listenSessionChanges(control));

    announceSessionChange(undefined, OTHER_TAB);

    await vi.waitFor(() => expect(control).toHaveBeenCalled());
    expect(onChange).not.toHaveBeenCalled();
  });

  test("sin BroadcastChannel (navegador antiguo) no falla", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    expect(() => announceSessionChange()).not.toThrow();
    const stop = listenSessionChanges(vi.fn());
    expect(() => stop()).not.toThrow();
  });

  test("si el canal falla al avisar, no interrumpe el inicio de sesión", () => {
    expect(() =>
      announceSessionChange(() => {
        throw new Error("sin canal");
      }),
    ).not.toThrow();
  });
});
