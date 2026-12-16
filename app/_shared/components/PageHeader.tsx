import { ReactNode } from "react";

import { Box } from "@mui/material";
import { Typography } from "@mui/material";

import {
  ENTER_EASING,
  splitTitle,
  TITLE_CHAR_ANIMATION,
  TITLE_CHAR_DURATION_MS,
  titleCharStep,
} from "@shared/utils/pageEnter";

import { TOUCH_MEDIA } from "../../theme";
import PageBreadcrumbs from "./PageBreadcrumbs";
import { usePageEnterAnimation } from "./PageEnter";

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  // Acciones de la página (Crear, Actualizar, Exportar...), a la derecha.
  children?: ReactNode;
  // Ruta según el menú sobre el título (formularios y detalles, B2). La
  // última miga es el título.
  breadcrumbs?: boolean;
  // Navegación de las migas (p. ej. confirmar antes de salir).
  onNavigate?: (href: string) => void;
}

// Solo para lectores de pantalla.
const visuallyHidden = {
  border: 0,
  clip: "rect(0 0 0 0)",
  height: "1px",
  margin: "-1px",
  overflow: "hidden",
  padding: 0,
  position: "absolute",
  whiteSpace: "nowrap",
  width: "1px",
} as const;

// Título que sube letra por letra al entrar a la pantalla. Cada palabra
// recorta sus letras (suben desde abajo de la línea) y no se corta al
// saltar de renglón. Los lectores de pantalla leen el título completo, no
// las letras sueltas.
function AnimatedTitle({ title }: { title: string }) {
  const words = splitTitle(title);
  const step = titleCharStep(words.reduce((total, word) => total + word.length, 0));
  // Posición en el título de la primera letra de cada palabra.
  const wordStarts = words.map((_, wordIndex) =>
    words.slice(0, wordIndex).reduce((total, word) => total + word.length, 0),
  );
  return (
    <>
      <Box component="span" sx={visuallyHidden}>
        {title}
      </Box>
      <span aria-hidden>
        {words.map((word, wordIndex) => (
          <AnimatedWord
            key={wordIndex}
            word={word}
            leadingSpace={wordIndex > 0}
            firstIndex={wordStarts[wordIndex]}
            step={step}
          />
        ))}
      </span>
    </>
  );
}

function AnimatedWord({
  word,
  leadingSpace,
  firstIndex,
  step,
}: {
  word: string[];
  leadingSpace: boolean;
  firstIndex: number;
  step: number;
}) {
  return (
    <>
      {leadingSpace && " "}
      <Box
        component="span"
        sx={{
          [`@keyframes ${TITLE_CHAR_ANIMATION}`]: {
            from: { opacity: 0, transform: "translateY(115%) rotate(6deg)" },
          },
          display: "inline-block",
          whiteSpace: "nowrap",
          overflow: "clip",
          // Sin recortar los trazos que bajan de la línea (g, j, p, y).
          pb: "0.12em",
          mb: "-0.12em",
          verticalAlign: "bottom",
        }}
      >
        {word.map((char, charIndex) => (
          <Box
            key={charIndex}
            component="span"
            sx={{
              display: "inline-block",
              transformOrigin: "0 100%",
              animation: `${TITLE_CHAR_ANIMATION} ${TITLE_CHAR_DURATION_MS}ms ${ENTER_EASING} both`,
              animationDelay: `${Math.round((firstIndex + charIndex) * step)}ms`,
            }}
          >
            {char}
          </Box>
        ))}
      </Box>
    </>
  );
}

// Encabezado de página: título principal (h1) y acciones.
export default function PageHeader({
  title,
  description,
  children,
  breadcrumbs = false,
  onNavigate,
}: PageHeaderProps) {
  const animateTitle = usePageEnterAnimation();

  return (
    <Box
      component="header"
      sx={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: { xs: "flex-start", sm: "center" },
        justifyContent: "space-between",
        columnGap: 2,
        rowGap: 1.5,
        mb: 3,
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        {breadcrumbs && <PageBreadcrumbs current={title} onNavigate={onNavigate} />}
        <Typography
          variant="h4"
          component="h1"
          sx={{
            color: "text.primary",
            fontSize: { xs: "1.625rem", sm: "2.125rem" },
            lineHeight: 1.2,
          }}
        >
          {animateTitle ? <AnimatedTitle title={title} /> : title}
        </Typography>
        {description && (
          <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
            {description}
          </Typography>
        )}
      </Box>
      {children && (
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 1,
            // En celular, fila propia bajo el título (sin importar su largo)
            // y la acción principal (botón contained) ocupa el espacio libre.
            width: { xs: "100%", sm: "auto" },
            "& > .MuiButton-contained": {
              flex: { xs: "1 1 auto", sm: "0 0 auto" },
            },
            // Botones de al menos 40 px de alto (48 px en pantallas táctiles).
            "& > .MuiButton-root": {
              minHeight: 40,
              [TOUCH_MEDIA]: { minHeight: 48 },
            },
          }}
        >
          {children}
        </Box>
      )}
    </Box>
  );
}
