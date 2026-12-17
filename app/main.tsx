import "./observability";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import AppProviders from "./AppProviders";
import { router } from "./router";
import { installClickRescue } from "@shared/utils/crossfade";
import { listenSessionChanges } from "@shared/utils/sessionSync";
import { registerServiceWorkerAfterLoad } from "@shared/utils/serviceWorker";

// Si en otra pestaña se inicia o cierra sesión, esta se recarga con la sesión
// vigente (antes seguía mostrando al usuario anterior).
listenSessionChanges(() => window.location.reload());

// Un toque a medio fundido (pestañas, navegación) llega a su destino.
installClickRescue();

// Archivos de /assets/ guardados en el teléfono (ver scripts/service-worker.mjs).
registerServiceWorkerAfterLoad();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
