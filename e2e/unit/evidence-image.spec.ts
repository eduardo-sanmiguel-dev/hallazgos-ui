import { describe, expect, test } from "vite-plus/test";

import {
  evidenceFileName,
  evidenceOutputType,
  formatFileSize,
  isLikelyImageFile,
} from "../../app/_shared/utils/evidenceImage";

// El API solo acepta JPG, PNG o WEBP y revisa que el contenido coincida.

describe("Imagen de evidencia", () => {
  test("acepta imágenes por MIME y por extensión cuando el navegador entrega type vacío", () => {
    expect(isLikelyImageFile(new Blob([], { type: "image/jpeg" }))).toBe(true);
    expect(isLikelyImageFile(new File([], "foto.HEIC", { type: "" }))).toBe(true);
    expect(isLikelyImageFile(new File([], "evidencia.jpg", { type: "" }))).toBe(true);
    expect(isLikelyImageFile(new File([], "documento.pdf", { type: "" }))).toBe(false);
    expect(isLikelyImageFile(new Blob([], { type: "application/pdf" }))).toBe(false);
  });

  test("PNG y WEBP se conservan; lo demás sale como JPG", () => {
    expect(evidenceOutputType("image/png")).toBe("image/png");
    expect(evidenceOutputType("image/webp")).toBe("image/webp");
    for (const type of ["image/jpeg", "image/heic", "image/gif", ""]) {
      expect(evidenceOutputType(type), type).toBe("image/jpeg");
    }
  });

  test("la extensión coincide con el tipo", () => {
    const now = new Date(1_700_000_000_000);
    expect(evidenceFileName("image/jpeg", now)).toBe("evidencia-1700000000000.jpg");
    expect(evidenceFileName("image/png", now)).toBe("evidencia-1700000000000.png");
    expect(evidenceFileName("image/webp", now)).toBe("evidencia-1700000000000.webp");
  });

  test("tamaño legible", () => {
    expect(formatFileSize(300)).toBe("1 KB");
    expect(formatFileSize(512 * 1024)).toBe("512 KB");
    expect(formatFileSize(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});
