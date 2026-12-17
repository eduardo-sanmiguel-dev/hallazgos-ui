// Real User Monitoring de OpenObserve: sesiones, errores del navegador, Web
// Vitals, llamadas a la API y grabación de sesiones. Solo se carga el SDK
// dinámicamente en producción (ahorra ~180 KB en el bundle inicial de
// desarrollo, bots o cargas con token) con VITE_OPENOBSERVE_* definidas y
// fuera de una máquina local (además, nginx de logs.comportarte.com solo
// acepta RUM de https://comportarte.com). La grabación no enmascara lo que se
// escribe: solo el dueño del proyecto consulta RUM.
import { useUserSessionStore } from "@store";
import { usePlantSelectionStore } from "@store/plantSelection.store";
import {
  hasSensitiveQuery,
  isBotNavigator,
  isLocalHostname,
  isTracedApiUrl,
  shouldSendRumEvent,
  trackPressTargets,
} from "@shared/utils/rum";
import { listenInstallPrompt } from "@shared/utils/installPrompt";
import { syncRumUser } from "@shared/utils/rumUser";
import { registerRumInstance } from "@shared/utils/rumActions";
import { readLastPlant } from "@shared/utils/lastPlant";

// Botón "Instalar app": el navegador avisa una sola vez al cargar, así que
// se escucha aquí, antes que cualquier componente (en todos los ambientes).
listenInstallPrompt();

const site = import.meta.env.VITE_OPENOBSERVE_SITE;
const clientToken = import.meta.env.VITE_OPENOBSERVE_CLIENT_TOKEN;
const organizationIdentifier = import.meta.env.VITE_OPENOBSERVE_ORG || "default";
const apiOrigin = import.meta.env.VITE_API_ORIGIN;

const common = {
  clientToken: clientToken ?? "",
  site,
  organizationIdentifier,
  service: "ui-comportarte",
  env: "production",
  // La misma versión del build que muestra el menú: permite verificar si
  // un error pertenece a una UI anterior o reapareció después de corregirlo.
  version: import.meta.env.VITE_APP_VERSION,
  apiVersion: "v1",
  insecureHTTP: false,
};

// Bots y navegadores automatizados no se monitorean (ver isBotNavigator).
const isBot = typeof navigator !== "undefined" && isBotNavigator(navigator);
const isLocal = typeof location !== "undefined" && isLocalHostname(location.hostname);
// Enlaces con token (restablecer contraseña, baja de correos): la grabación
// guarda la URL completa y beforeSend no la alcanza, así que esa carga de la
// página no se monitorea.
const hasToken = typeof location !== "undefined" && hasSensitiveQuery(location.search);

if (
  import.meta.env.MODE === "production" &&
  site &&
  clientToken &&
  !isBot &&
  !isLocal &&
  !hasToken
) {
  // Carga asíncrona: no bloquea el primer pintado ni engorda el bundle inicial.
  // Un fallo del monitoreo nunca debe impedir que la app cargue.
  void Promise.all([import("@openobserve/browser-rum"), import("@openobserve/browser-logs")])
    .then(([{ openobserveRum }, { openobserveLogs }]) => {
      trackPressTargets(window);
      openobserveRum.init({
        ...common,
        applicationId: "comportarte-ui",
        sessionSampleRate: 100,
        // 100 % de sesiones en RUM → Sesiones, sin ocultar lo que se escribe
        // (con "mask-user-input" todo salía como ***; solo el dueño consulta
        // RUM). El SDK oculta siempre, sin opción, los <input> type password,
        // email y tel.
        sessionReplaySampleRate: 100,
        defaultPrivacyLevel: "allow",
        trackUserInteractions: true,
        trackResources: true,
        trackLongTasks: true,
        beforeSend: shouldSendRumEvent,
        // Enlaza cada llamada a la API con su traza del servidor (salvo la
        // verificación de sesión: ver isTracedApiUrl).
        ...(apiOrigin && {
          allowedTracingUrls: [
            {
              match: (url: string) => isTracedApiUrl(url, apiOrigin),
              propagatorTypes: ["tracecontext"],
            },
          ],
          traceSampleRate: 100,
        }),
      });

      openobserveRum.startSessionReplayRecording();
      registerRumInstance(openobserveRum);

      openobserveLogs.init({ ...common, forwardErrorsToLogs: true });

      // También actualiza nombre y correo cuando cambia el perfil del mismo ID.
      syncRumUser(useUserSessionStore, openobserveRum, usePlantSelectionStore, readLastPlant);
    })
    .catch((error) => {
      console.error("No se pudo iniciar el monitoreo de OpenObserve", error);
    });
}
