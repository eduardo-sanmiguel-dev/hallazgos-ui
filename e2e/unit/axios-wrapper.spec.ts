import { describe, expect, test } from "vite-plus/test";

import { applyRequestHeaders } from "../../app/_services/axiosWrapper";

describe("axiosWrapper: cabeceras por petición", () => {
  test("no fija Content-Type en peticiones GET sin cuerpo (evita preflight OPTIONS)", () => {
    const config = applyRequestHeaders({ headers: {} as Record<string, unknown> });
    expect(config.headers["Accept"]).toBe("application/json");
    expect(config.headers["Content-Type"]).toBeUndefined();
  });

  test("fija Content-Type: application/json cuando hay cuerpo JSON", () => {
    const config = applyRequestHeaders({
      headers: {} as Record<string, unknown>,
      data: { name: "Planta Norte" },
    });
    expect(config.headers["Accept"]).toBe("application/json");
    expect(config.headers["Content-Type"]).toBe("application/json");
  });

  test("no fija Content-Type cuando el cuerpo es FormData", () => {
    const formData = new FormData();
    formData.append("description", "Prueba");
    const config = applyRequestHeaders({
      headers: {} as Record<string, unknown>,
      data: formData,
    });
    expect(config.headers["Accept"]).toBe("application/json");
    expect(config.headers["Content-Type"]).toBeUndefined();
  });
});
