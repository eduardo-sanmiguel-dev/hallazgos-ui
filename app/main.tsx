import "./observability";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import AppProviders from "./AppProviders";
import { router } from "./router";
import { listenSessionChanges } from "@shared/utils/sessionSync";

// Si en otra pestaña se inicia o cierra sesión, esta se recarga con la sesión
// vigente (antes seguía mostrando al usuario anterior).
listenSessionChanges(() => window.location.reload());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
