import { redirect, type LoaderFunctionArgs } from "react-router-dom";
import type { User } from "@interfaces";
import { NO_EVIDENCE_PERMISSIONS, useUserSessionStore } from "@store";
import { notifySessionEnded } from "@services/sessionEvents";
import { getQueryClient } from "@shared/libs/queryClient";
import { canonicalPath, loginPathFor, safeNextPath } from "@shared/utils/nextPath";
import { networkRetryDelay, retryNetworkErrors } from "@shared/utils/networkRetry";
import { SESSION_CHECK_PATH } from "@shared/utils/rum";

// Se abren sin sesión: páginas legales y el enlace de baja con token de los
// correos anteriores. Sin token (correos actuales) la baja pide iniciar sesión.
const PUBLIC_PATHS = new Set(["/privacy", "/terms"]);
const isPublic = (url: URL) =>
  PUBLIC_PATHS.has(url.pathname) ||
  (url.pathname === "/unsubscribe" && !!url.searchParams.get("token"));

const applySessionUser = (user: User) => {
  const store = useUserSessionStore.getState();
  const current = store.id === user.id ? store.manufacturingPlantsCurrent : [];
  store.setSession({
    ...user,
    evidencePermissions: user.evidencePermissions ?? NO_EVIDENCE_PERMISSIONS,
    manufacturingPlantsCurrent:
      user.manufacturingPlants.length === 1
        ? [user.manufacturingPlants[0].id]
        : current.filter((id) => user.manufacturingPlants.some((p) => p.id === id)),
  });
  getQueryClient().setQueryData(["current-user"], user);
};

// Ya se verificó la sesión con la API en esta carga de la página. Antes de
// eso, el usuario del store viene del almacenamiento local (otra pestaña pudo
// cerrar sesión y recargar esta): la primera verificación siempre bloquea.
let verifiedThisPageLoad = false;

// HttpOnly cookies stay with the browser. Nest validates identity and permissions.
export async function sessionLoader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const canonical = canonicalPath(url.pathname, url.search);
  if (canonical) return redirect(canonical);
  if (isPublic(url)) return null;
  const apiUrl = import.meta.env.VITE_API_URL;
  const token = url.searchParams.get("token");
  if (url.pathname === "/" && token) {
    const response = await fetch(`${apiUrl}/auth/check-token-restore-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      signal: request.signal,
      body: JSON.stringify({ token }),
    });
    if (!response.ok || (await response.json()).statusCode) return redirect("/");
    return null;
  }
  const client = getQueryClient();
  const fetchSession = () =>
    client.fetchQuery({
      queryKey: ["authenticated-user"],
      staleTime: 60_000,
      // Un corte de red se reintenta solo (antes uno de medio segundo mostraba
      // "No se pudo mostrar esta página" y el usuario debía pulsar Reintentar).
      retry: retryNetworkErrors,
      retryDelay: networkRetryDelay,
      queryFn: async () => {
        // Petición "simple" (sin cabeceras propias ni Content-Type, que un GET
        // no necesita): así el navegador no hace un preflight OPTIONS antes, en
        // la ruta crítica de toda primera carga (ver isTracedApiUrl).
        const response = await fetch(`${apiUrl}${SESSION_CHECK_PATH}`, {
          credentials: "include",
          signal: AbortSignal.timeout(30_000),
        });
        if (response.status === 401 || response.status === 403) return null;
        if (!response.ok) throw new Error("No se pudo verificar la sesión. Intenta de nuevo.");
        return (await response.json()) as User;
      },
    });

  // Con la sesión ya hidratada en esta pestaña no bloqueamos la navegación
  // SPA cada 60 s esperando la red (crítico en señal débil dentro de planta):
  // revalidamos en segundo plano y avisamos si la sesión caducó.
  const store = useUserSessionStore.getState();
  if (verifiedThisPageLoad && url.pathname !== "/" && store.id > 0) {
    void fetchSession()
      .then((refreshed) => {
        if (!refreshed) {
          // Avisar primero marca `sessionEnded` antes de limpiar el store: así
          // MainLayout no reactiva `useQuery(["current-user"])` con otro 401 y
          // SessionEndedDialog aún conoce el `userId` para consultar borradores.
          notifySessionEnded();
          useUserSessionStore.getState().resetSession();
          return;
        }
        applySessionUser(refreshed);
      })
      .catch(() => undefined);
    return null;
  }

  const user = await fetchSession();
  if (request.signal.aborted) return null;
  verifiedThisPageLoad = true;
  if (!user) {
    store.resetSession();
    if (url.pathname !== "/") return redirect(loginPathFor(url.pathname, url.search));
    return null;
  }
  applySessionUser(user);
  if (url.pathname === "/")
    return redirect(safeNextPath(url.searchParams.get("next")) ?? "/dashboard");
  return null;
}
