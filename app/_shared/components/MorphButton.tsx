import { useLayoutEffect, useRef } from "react";

import { Button, type ButtonProps } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";

import {
  BUTTON_MORPH_ANIMATION_ID,
  BUTTON_MORPH_MS,
  circleClip,
  fullClip,
} from "@shared/utils/buttonMorph";
import { canAnimateEnter, ENTER_EASING } from "@shared/utils/pageEnter";
import { interrupt, returnDuration } from "@shared/utils/interruptible";

/**
 * Botón principal que, mientras `loading`, se convierte en el indicador de
 * carga (ver buttonMorph.ts). El texto sigue en el botón (transparente): el
 * lector de pantalla lo sigue leyendo. Con "reducir movimiento" o la pestaña
 * oculta cambia sin animar.
 */
type PaletteKey = "primary" | "secondary" | "error" | "warning" | "info" | "success";

// En círculo conserva el color del botón (no el gris de deshabilitado): es el
// mismo botón trabajando. El indicador, en el color del texto del botón.
const morphSx =
  (color: ButtonProps["color"]): SxProps<Theme> =>
  (theme) => {
    const key: PaletteKey = color && color !== "inherit" ? (color as PaletteKey) : "primary";
    const palette = theme.palette[key];
    return {
      "&.MuiButton-loading.MuiButton-contained": {
        backgroundColor: palette.main,
        "& .MuiButton-loadingIndicator": { color: palette.contrastText },
      },
    };
  };

export default function MorphButton({ loading: loadingProp, sx, ...props }: ButtonProps) {
  const loading = !!loadingProp;
  const ref = useRef<HTMLButtonElement>(null);
  const animation = useRef<Animation | null>(null);
  // Si ya está (o va) en círculo: al montar sin cargar no se anima nada.
  const morphed = useRef(false);

  useLayoutEffect(() => {
    const button = ref.current;
    if (!button || loading === morphed.current) return;
    morphed.current = loading;
    const full = fullClip(getComputedStyle(button).borderRadius);
    const circle = circleClip(button.offsetHeight);
    // Si aún se encogía (respuesta rápida: la mitad tarda < 100 ms), regresa
    // desde donde va y en lo que ya había recorrido; antes saltaba a círculo.
    const taken = interrupt(animation.current, () => getComputedStyle(button).clipPath);
    animation.current?.cancel();
    const current = button.animate(
      [
        { clipPath: taken?.from ?? (loading ? full : circle) },
        { clipPath: loading ? circle : full },
      ],
      {
        id: BUTTON_MORPH_ANIMATION_ID,
        duration: canAnimateEnter() ? returnDuration(taken?.progress, BUTTON_MORPH_MS) : 0,
        easing: ENTER_EASING,
        fill: "forwards",
      },
    );
    animation.current = current;
    // De vuelta a su forma no queda ningún recorte.
    if (!loading) {
      current.finished.then(
        () => current.cancel(),
        () => {},
      );
    }
  }, [loading]);

  return (
    <Button
      ref={ref}
      {...props}
      sx={[morphSx(props.color), ...(Array.isArray(sx) ? sx : [sx])]}
      loading={loading}
      loadingPosition="center"
    />
  );
}
