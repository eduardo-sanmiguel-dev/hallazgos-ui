// Ruta a la que regresar después de iniciar sesión (`/?next=...`), p. ej. el
// enlace "Ver hallazgo" de un correo abierto sin sesión. Sin dependencias: la
// usa también el proxy.

export const NEXT_PARAM = "next";

/**
 * Solo rutas internas ("/hallazgos?evidenceId=1"). Descarta URLs de otro
 * sitio ("https://...", "//sitio", "/\\sitio") para no redirigir fuera de la
 * app, y "/" (el login).
 */
export const safeNextPath = (value: string | null | undefined) => {
  if (!value || !value.startsWith("/") || value === "/") return null;
  if (value.startsWith("//") || value.startsWith("/\\")) return null;
  // Lo que el navegador entendería como otro origen.
  try {
    const url = new URL(value, "http://app.local");
    if (url.origin !== "http://app.local") return null;
    // Se valida también el resultado normalizado: "/.//sitio" pasa las
    // revisiones de arriba pero queda como "//sitio" (otro sitio).
    const path = `${url.pathname}${url.search}`;
    return path.startsWith("//") || path.startsWith("/\\") ? null : path;
  } catch {
    return null;
  }
};

/**
 * Forma canónica de una ruta pedida: sin diagonales al final ("/hallazgos/")
 * ni repetidas al inicio. "//sitio.com/" no puede quedar como "//sitio.com":
 * el navegador lo tomaría como otro sitio y el redirect sacaría al visitante
 * de la app. Devuelve null si la ruta ya es canónica.
 */
export const canonicalPath = (pathname: string, search: string) => {
  const canonical = `/${pathname.replace(/^\/+|\/+$/g, "")}`;
  return canonical === pathname ? null : `${canonical}${search}`;
};

/** "/" con la ruta de regreso, para el login. */
export const loginPathFor = (pathname: string, search: string) => {
  const next = safeNextPath(`${pathname}${search}`);
  return next ? `/?${NEXT_PARAM}=${encodeURIComponent(next)}` : "/";
};
