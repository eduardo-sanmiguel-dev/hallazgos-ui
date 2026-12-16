import { forwardRef, type ReactElement, type Ref } from "react";

import { Slide } from "@mui/material";
import type { TransitionProps } from "@mui/material/transitions";

/**
 * Transición compartida para diálogos a pantalla completa. Evita acoplar
 * otros módulos (EPP, CIAEL) al módulo de Hallazgos.
 */
export const SlideUpTransition = forwardRef(function SlideUpTransition(
  props: TransitionProps & {
    children: ReactElement;
  },
  ref: Ref<unknown>,
) {
  return <Slide direction="up" ref={ref} {...props} />;
});

export default SlideUpTransition;
