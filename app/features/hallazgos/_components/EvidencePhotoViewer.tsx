import { KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import Image from "@shared/components/AppImage";
import { useFlingToDismiss } from "@hooks/useFlingToDismiss";
import { usePhotoStatus } from "@routes/hallazgos/_lib/photoStatus";
import {
  hasSeenPhotoPeek,
  markPhotoPeekSeen,
  peekDirection,
  peekKeyframes,
  PHOTO_PEEK_ANIMATION_ID,
  PHOTO_PEEK_DELAY_MS,
  PHOTO_PEEK_MS,
  shouldPeek,
} from "@routes/hallazgos/_lib/photoPeek";

import { Box } from "@mui/material";
import { CircularProgress } from "@mui/material";
import { Dialog } from "@mui/material";
import { IconButton } from "@mui/material";
import { Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";

export interface EvidencePhoto {
  src: string;
  title: string;
  /** Texto alternativo: etapa, hallazgo, lugar y descripción (ver evidencePhotoAlt). */
  alt: string;
}

interface Props {
  photos: EvidencePhoto[];
  /** Foto abierta; null cierra el visor. */
  index: number | null;
  onChange: (index: number | null) => void;
  /**
   * Se abrió creciendo desde su miniatura (shared element): sin el fundido
   * del diálogo, que el navegador fotografiaría aún transparente.
   */
  sharedTransition?: boolean;
}

const overlayButtonSx = {
  position: "absolute",
  zIndex: 2,
  color: "common.white",
  backgroundColor: "rgba(0, 0, 0, 0.45)",
  "&:hover": { backgroundColor: "rgba(0, 0, 0, 0.65)" },
} as const;

// Sin `scrollend` (navegadores anteriores), la tira se da por detenida tras
// esta pausa sin desplazarse.
const SETTLE_FALLBACK_MS = 150;
const supportsScrollEnd = typeof window !== "undefined" && "onscrollend" in window;

const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Una foto de la tira, con su aviso mientras llega o si falló. */
function PhotoSlide({ photo, current }: { photo: EvidencePhoto; current: boolean }) {
  // Con mala señal la foto tarda: se avisa mientras llega o si falló.
  const { status, onLoad, onError } = usePhotoStatus(photo.src);
  return (
    <Box
      // Las que no se ven quedan fuera del lector de pantalla y del Tab.
      inert={!current}
      aria-hidden={!current || undefined}
      data-photo-slide
      sx={{
        position: "relative",
        flex: "0 0 100%",
        height: "100%",
        scrollSnapAlign: "center",
        // Un deslizamiento rápido avanza una sola foto, no se salta ninguna.
        scrollSnapStop: "always",
      }}
    >
      <Image
        unoptimized
        src={photo.src}
        alt={photo.alt}
        fill
        sizes="100vw"
        style={{
          objectFit: "contain",
          visibility: status === "error" ? "hidden" : undefined,
        }}
        // Pocas fotos (hasta 3): todas listas para cuando se deslice.
        priority
        onLoad={onLoad}
        onError={onError}
      />
      <Box
        component="output"
        aria-live="polite"
        sx={{
          position: "absolute",
          inset: 0,
          zIndex: 1,
          display: status === "loaded" ? "none" : "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 1.5,
          color: "common.white",
          pointerEvents: "none",
        }}
      >
        {status === "loading" && (
          <>
            <CircularProgress color="inherit" aria-hidden />
            <Typography variant="body2">Cargando foto…</Typography>
          </>
        )}
        {status === "error" && <Typography variant="body2">No se pudo cargar la foto.</Typography>}
      </Box>
    </Box>
  );
}

// Visor de las fotos del hallazgo a pantalla completa, de borde a borde. Con
// varias fotos se pasa de una a otra deslizando (scroll snap: siempre se
// detiene en una foto completa) o con las flechas (botones o teclado).
export default function EvidencePhotoViewer({
  photos,
  index,
  onChange,
  sharedTransition = false,
}: Props) {
  const titleId = useId();
  const photo = index === null ? null : photos[index];
  const hasMany = photos.length > 1;
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  // La tira ya montada (el diálogo la monta un render después de abrir).
  const [strip, setStrip] = useState<HTMLDivElement | null>(null);
  // Foto en la que está la tira: lo que ya se ve no se vuelve a desplazar.
  const shownRef = useRef<number | null>(null);
  const settleTimer = useRef<number | undefined>(undefined);
  const viewerRef = useRef<HTMLDivElement | null>(null);

  // Lanzar la foto hacia arriba o abajo cierra el visor (fling).
  useFlingToDismiss(strip, {
    backdrop: () => viewerRef.current,
    onDismiss: () => onChange(null),
  });

  const go = (step: number) => {
    if (index === null) return;
    onChange((index + step + photos.length) % photos.length);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!hasMany) return;
    if (event.key === "ArrowLeft") go(-1);
    if (event.key === "ArrowRight") go(1);
  };

  // Al abrir, la tira ya está en la foto elegida (sin desplazarse hasta ella).
  const attachScroller = (node: HTMLDivElement | null) => {
    scrollerRef.current = node;
    setStrip(node);
    if (!node || index === null || shownRef.current !== null) return;
    node.scrollLeft = index * node.clientWidth;
    shownRef.current = index;
  };

  // Flechas o teclado: la tira se desplaza hasta la foto nueva.
  useEffect(() => {
    if (index === null) {
      shownRef.current = null;
      return;
    }
    const scroller = scrollerRef.current;
    if (!scroller || shownRef.current === index) return;
    shownRef.current = index;
    scroller.scrollTo({
      left: index * scroller.clientWidth,
      behavior: prefersReducedMotion() ? "instant" : "smooth",
    });
  }, [index]);

  // La primera vez, en pantalla táctil, la tira se asoma hacia la foto vecina
  // y regresa: deja ver que se puede deslizar. Si ya se empezó a deslizar, se
  // detiene.
  useEffect(() => {
    const scroller = strip;
    if (!scroller) return;
    const peek = shouldPeek({
      photos: photos.length,
      touch: window.matchMedia("(pointer: coarse)").matches,
      reduceMotion: prefersReducedMotion(),
      seen: hasSeenPhotoPeek(),
    });
    if (!peek) return;
    markPhotoPeekSeen();
    const keyframes = peekKeyframes(peekDirection(shownRef.current ?? 0, photos.length));
    const animations = Array.from(scroller.children).map((slide) =>
      slide.animate(keyframes, {
        duration: PHOTO_PEEK_MS,
        delay: PHOTO_PEEK_DELAY_MS,
        id: PHOTO_PEEK_ANIMATION_ID,
      }),
    );
    const stop = () => animations.forEach((animation) => animation.cancel());
    scroller.addEventListener("touchstart", stop, { once: true, passive: true });
    scroller.addEventListener("wheel", stop, { once: true, passive: true });
    return () => {
      stop();
      scroller.removeEventListener("touchstart", stop);
      scroller.removeEventListener("wheel", stop);
    };
  }, [strip, photos.length]);

  // Deslizando: al detenerse en otra foto, esa es la abierta.
  const onSettled = () => {
    const scroller = scrollerRef.current;
    if (!scroller || index === null || !scroller.clientWidth) return;
    const settled = Math.round(scroller.scrollLeft / scroller.clientWidth);
    if (settled === shownRef.current || !photos[settled]) return;
    shownRef.current = settled;
    onChange(settled);
  };

  return (
    <Dialog
      fullScreen
      open={!!photo}
      onClose={() => onChange(null)}
      onKeyDown={onKeyDown}
      transitionDuration={sharedTransition ? 0 : undefined}
      aria-labelledby={titleId}
      // Negro también detrás de los botones del sistema (sin la zona segura
      // que agregan los demás diálogos a pantalla completa).
      // Transparente: al lanzar la foto, el fondo se aclara hacia la página.
      slotProps={{
        paper: { sx: { pb: 0, backgroundColor: "transparent", backgroundImage: "none" } },
      }}
    >
      <Box
        ref={viewerRef}
        data-photo-viewer
        sx={{
          position: "relative",
          width: "100vw",
          height: "100dvh",
          backgroundColor: "black",
        }}
      >
        <IconButton
          onClick={() => onChange(null)}
          sx={{ ...overlayButtonSx, top: 12, right: 12 }}
          aria-label="Cerrar imagen"
        >
          <CloseIcon />
        </IconButton>

        {photo && (
          <Typography
            id={titleId}
            variant="subtitle1"
            sx={{
              position: "absolute",
              top: 18,
              left: 18,
              right: 72,
              zIndex: 2,
              width: "fit-content",
              color: "common.white",
              backgroundColor: "rgba(0, 0, 0, 0.45)",
              px: 1.5,
              py: 0.5,
              borderRadius: 1,
            }}
          >
            {photo.title}
            {hasMany && ` · ${(index ?? 0) + 1} de ${photos.length}`}
          </Typography>
        )}

        {hasMany && (
          <>
            <IconButton
              onClick={() => go(-1)}
              sx={{
                ...overlayButtonSx,
                left: 12,
                top: "50%",
                transform: "translateY(-50%)",
              }}
              aria-label="Foto anterior"
            >
              <ChevronLeftIcon fontSize="large" />
            </IconButton>
            <IconButton
              onClick={() => go(1)}
              sx={{
                ...overlayButtonSx,
                right: 12,
                top: "50%",
                transform: "translateY(-50%)",
              }}
              aria-label="Foto siguiente"
            >
              <ChevronRightIcon fontSize="large" />
            </IconButton>
          </>
        )}

        <Box
          ref={attachScroller}
          data-photo-strip
          onScrollEnd={onSettled}
          onScroll={
            supportsScrollEnd
              ? undefined
              : () => {
                  window.clearTimeout(settleTimer.current);
                  settleTimer.current = window.setTimeout(onSettled, SETTLE_FALLBACK_MS);
                }
          }
          sx={{
            display: "flex",
            width: "100%",
            height: "100%",
            overflowX: hasMany ? "auto" : "hidden",
            overflowY: "hidden",
            scrollSnapType: "x mandatory",
            // Lo horizontal es del navegador (pasar de foto); lo vertical,
            // del gesto para cerrar.
            touchAction: "pan-x pinch-zoom",
            // Pasar de la última foto no arrastra la página ni el gesto de atrás.
            overscrollBehaviorX: "contain",
            scrollbarWidth: "none",
            "&::-webkit-scrollbar": { display: "none" },
          }}
        >
          {photos.map((item, itemIndex) => (
            <PhotoSlide key={item.src} photo={item} current={itemIndex === index} />
          ))}
        </Box>
      </Box>
    </Dialog>
  );
}
