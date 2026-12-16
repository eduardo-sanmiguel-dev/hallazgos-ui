import { afterEach, describe, expect, test, vi } from "vite-plus/test";

import { connectDeploymentUpdates } from "../../app/_services/deploymentUpdates";

class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;

  constructor(public readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  close() {
    this.closed = true;
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.();
  }
}

describe("connectDeploymentUpdates", () => {
  afterEach(() => {
    FakeWebSocket.instances = [];
    vi.unstubAllGlobals();
  });

  test("no cierra ni reabre el socket al volver a la pestaña si está OPEN o CONNECTING", () => {
    const windowListeners: Record<string, () => void> = {};
    const docListeners: Record<string, () => void> = {};

    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.stubGlobal("window", {
      sessionStorage: { getItem: () => null, setItem: () => {} },
      addEventListener: (type: string, fn: () => void) => {
        windowListeners[type] = fn;
      },
      removeEventListener: (type: string) => {
        delete windowListeners[type];
      },
    });
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: (type: string, fn: () => void) => {
        docListeners[type] = fn;
      },
      removeEventListener: (type: string) => {
        delete docListeners[type];
      },
    });

    const disconnect = connectDeploymentUpdates("wss://api.test/ws", "v1", () => false);
    expect(FakeWebSocket.instances).toHaveLength(1);
    const first = FakeWebSocket.instances[0];

    // Mientras está CONNECTING, visibilitychange/online/pageshow no reconecta.
    docListeners.visibilitychange();
    windowListeners.online();
    windowListeners.pageshow();
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(first.closed).toBe(false);

    // Con el socket OPEN tampoco se cierra ni se reabre.
    first.readyState = FakeWebSocket.OPEN;
    docListeners.visibilitychange();
    windowListeners.online();
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(first.closed).toBe(false);

    // Si se cerró, resume() sí reconecta.
    first.readyState = FakeWebSocket.CLOSED;
    docListeners.visibilitychange();
    expect(FakeWebSocket.instances).toHaveLength(2);

    disconnect();
  });
});
