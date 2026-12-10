import { useEffect } from "react";

// El esqueleto de la carga inicial vive en index.html, fuera de React: se ve
// desde el primer instante y sigue mientras se verifica la sesión. Se quita
// cuando la app ya pintó su primera pantalla (o la de error).
export const APP_SHELL_ID = "app-shell";

/** Quita el esqueleto y las marcas que dejó app-shell.js en <html> (el tema
 * de la carga ya no debe pintar el fondo si la persona cambia de tema). */
export function removeAppShell() {
  document.getElementById(APP_SHELL_ID)?.remove();
  document.documentElement.removeAttribute("data-shell-theme");
  document.documentElement.removeAttribute("data-shell");
}

/** Quita el esqueleto inicial al montar la primera pantalla. */
export function useRemoveAppShell() {
  useEffect(() => {
    removeAppShell();
  }, []);
}
