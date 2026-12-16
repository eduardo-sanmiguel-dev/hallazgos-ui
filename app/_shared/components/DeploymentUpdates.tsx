import { useEffect } from "react";
import { toast } from "sonner";

import { hasUnsavedWork } from "@hooks/useBeforeUnload";
import { connectDeploymentUpdates } from "@services/deploymentUpdates";

export default function DeploymentUpdates() {
  useEffect(() => {
    const version = import.meta.env.VITE_APP_VERSION;
    const apiUrl = import.meta.env.VITE_API_URL;
    if (!version || !apiUrl) return;

    const url = new URL(`${apiUrl.replace(/\/$/, "")}/deployments/ws`);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    let active = true;

    const disconnect = connectDeploymentUpdates(
      url.href,
      version,
      async (publishedVersion, target) => {
        // Confirmar que la UI responde también cuando se despliega solo la API.
        // En un deploy de UI, además debe estar sirviendo el build anunciado.
        const response = await fetch("/deployment-version.json", {
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        });
        if (!active || !response.ok) return false;
        if (target === "ui" && (await response.json()).version !== publishedVersion) {
          return false;
        }
        if (!active) return false;
        // Con cambios sin guardar (p. ej. cámara abierta o inspección en curso)
        // nunca recargamos encima: avisamos para que actualice al terminar.
        if (hasUnsavedWork()) {
          toast.info("Hay una actualización disponible", {
            id: "deployment-update",
            description: "Termina de guardar tus cambios y actualiza para cargar la nueva versión.",
            duration: Infinity,
            closeButton: true,
            action: {
              label: "Actualizar ahora",
              onClick: () => window.location.reload(),
            },
          });
          return true;
        }
        window.location.reload();
        return true;
      },
    );

    return () => {
      active = false;
      disconnect();
    };
  }, []);

  return null;
}
