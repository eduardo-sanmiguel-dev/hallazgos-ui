import { useEffect } from "react";

// Una salida a propósito que ya avisó por su cuenta (p. ej. "Tu sesión
// terminó" → login): no se pregunta otra vez.
let unloadAllowed = false;
// Formularios montados con cambios sin guardar: permite que DeploymentUpdates
// evite recargar la pestaña encima del trabajo del usuario.
let activeGuards = 0;

/** La siguiente recarga o salida de la página no pregunta. */
export const allowUnload = () => {
  unloadAllowed = true;
};

/** Hay algún formulario en pantalla con cambios sin guardar. */
export const hasUnsavedWork = () => !unloadAllowed && activeGuards > 0;

// Aviso nativo del navegador al recargar o cerrar la pestaña con algo
// capturado. El texto lo pone el navegador; no se puede cambiar. La
// navegación dentro de la app (router.push) no lo dispara.
export function useBeforeUnload(active: boolean) {
  useEffect(() => {
    if (!active) return;
    activeGuards += 1;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (unloadAllowed) return;
      event.preventDefault();
      // Safari y Chrome anteriores a la 119 lo piden además de preventDefault.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      activeGuards = Math.max(0, activeGuards - 1);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [active]);
}
