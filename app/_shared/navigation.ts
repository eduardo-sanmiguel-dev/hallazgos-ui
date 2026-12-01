import { useMemo } from "react";
import {
  useLocation,
  useNavigate,
  useSearchParams as useRouterSearchParams,
} from "react-router-dom";

import { canCrossfade } from "@shared/utils/crossfade";

interface NavigateOptions {
  scroll?: boolean;
  // Funde la pantalla actual con la nueva (pestañas que son rutas, p. ej.
  // Gemba Walk). React Router espera a que la ruta cargue antes de fundir.
  crossfade?: boolean;
}

const toRouterOptions = (options?: NavigateOptions) => ({
  preventScrollReset: options?.scroll === false,
  viewTransition: !!options?.crossfade && canCrossfade(),
});

// One navigation API for feature modules, independent of the build tool.
export function useRouter() {
  const navigate = useNavigate();
  return useMemo(
    () => ({
      push: (href: string, options?: NavigateOptions) => {
        void navigate(href, toRouterOptions(options));
      },
      replace: (href: string, options?: NavigateOptions) => {
        void navigate(href, { replace: true, ...toRouterOptions(options) });
      },
    }),
    [navigate],
  );
}

export function usePathname() {
  return useLocation().pathname;
}
export function useSearchParams() {
  return useRouterSearchParams()[0];
}
