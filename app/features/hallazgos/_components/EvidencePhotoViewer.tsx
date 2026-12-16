import {
  KeyboardEvent,
  PointerEvent,
  ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";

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
import {
  containedRect,
  isInside,
  stepZoom,
  wheelZoom,
  ZOOM_CLICK,
  ZOOM_MAX,
  ZOOM_MIN,
  zoomOrigin,
  zoomPercent,
  type Point,
} from "@routes/hallazgos/_lib/photoZoom";
import { ENTER_EASING } from "@shared/utils/pageEnter";
import { createAppTheme } from "../../../theme";

import { Box } from "@mui/material";
import { CircularProgress } from "@mui/material";
import { Dialog } from "@mui/material";
import { IconButton } from "@mui/material";
import { Tooltip } from "@mui/material";
import { Typography } from "@mui/material";
import { useMediaQuery } from "@mui/material";
import { ThemeProvider, type Theme } from "@mui/material/styles";
import CloseIcon from "@mui/icons-material/Close";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import ZoomInIcon from "@mui/icons-material/ZoomIn";
import ZoomOutIcon from "@mui/icons-material/ZoomOut";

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
  /**
   * Datos de la foto que se ve, en un panel a la derecha (solo en escritorio:
   * en celular la foto ocupa todo).
   */
  details?: (index: number) => ReactNode;
}

const overlayButtonSx = {
  position: "absolute",
  zIndex: 2,
  color: "common.white",
  backgroundColor: "rgba(0, 0, 0, 0.45)",
  "&:hover": { backgroundColor: "rgba(0, 0, 0, 0.65)" },
} as const;

/** Ancho del panel de detalles en escritorio. */
export const PHOTO_DETAILS_WIDTH = 360;

// Sin `scrollend` (navegadores anteriores), la tira se da por detenida tras
// esta pausa sin desplazarse.
const SETTLE_FALLBACK_MS = 150;
const supportsScrollEnd = typeof window !== "undefined" && "onscrollend" in window;

const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// El panel va sobre negro: siempre con el tema oscuro (contraste AA con sus
// propios colores), sea cual sea el de la aplicación.
let panelTheme: Theme | undefined;
const darkPanelTheme = () => (panelTheme ??= createAppTheme("dark"));

/** Una foto de la tira, con su aviso mientras llega o si falló. */
function PhotoSlide({
  photo,
  current,
  zoom,
  onZoom,
}: {
  photo: EvidencePhoto;
  current: boolean;
  /** Zoom de la foto a la vista (1 = completa). */
  zoom: number;
  onZoom: (zoom: number) => void;
}) {
  // Con mala señal la foto tarda: se avisa mientras llega o si falló.
  const { status, onLoad, onError } = usePhotoStatus(photo.src);
  const slideRef = useRef<HTMLDivElement | null>(null);
  // Solo el mouse amplía con clic: el dedo ya tiene el pellizco.
  const pointerType = useRef("mouse");
  const zoomed = current && zoom > ZOOM_MIN;

  /** Dónde está la foto en la caja (sin las franjas negras) y el punto del cursor. */
  const measure = (clientX: number, clientY: number) => {
    const slide = slideRef.current;
    const img = slide?.querySelector("img");
    if (!slide || !img?.naturalWidth || status !== "loaded") return null;
    const box = slide.getBoundingClientRect();
    return {
      img,
      slide,
      rect: containedRect(
        { width: box.width, height: box.height },
        { width: img.naturalWidth, height: img.naturalHeight },
      ),
      point: { x: clientX - box.left, y: clientY - box.top } as Point,
    };
  };

  /** El zoom se centra en el punto bajo el cursor. */
  const aimAt = (img: HTMLImageElement, origin: Point) => {
    img.style.transformOrigin = `${origin.x}px ${origin.y}px`;
  };

  // La lupa solo sobre la foto (no en las franjas negras); ampliada, la foto
  // sigue al cursor.
  const onPointerMove = (event: PointerEvent) => {
    pointerType.current = event.pointerType;
    if (!current || event.pointerType !== "mouse") return;
    const spot = measure(event.clientX, event.clientY);
    if (!spot) return;
    spot.slide.toggleAttribute("data-over-photo", isInside(spot.point, spot.rect));
    if (zoomed) aimAt(spot.img, zoomOrigin(spot.point, spot.rect));
  };

  const onClick = (event: { clientX: number; clientY: number }) => {
    if (!current || pointerType.current !== "mouse") return;
    if (zoomed) {
      onZoom(ZOOM_MIN);
      return;
    }
    const spot = measure(event.clientX, event.clientY);
    if (!spot || !isInside(spot.point, spot.rect)) return;
    aimAt(spot.img, zoomOrigin(spot.point, spot.rect));
    onZoom(ZOOM_CLICK);
  };

  // La rueda acerca y aleja (sin listener pasivo: evita que la página o el
  // navegador hagan zoom). De lado sigue pasando de foto.
  const onWheel = useEffectEvent((event: WheelEvent) => {
    const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (sideways && !event.ctrlKey && zoom === ZOOM_MIN) return;
    const spot = measure(event.clientX, event.clientY);
    if (!spot) return;
    if (zoom === ZOOM_MIN && !isInside(spot.point, spot.rect)) return;
    event.preventDefault();
    if (zoom === ZOOM_MIN) aimAt(spot.img, zoomOrigin(spot.point, spot.rect));
    onZoom(wheelZoom(zoom, event.deltaY));
  });

  useEffect(() => {
    const slide = slideRef.current;
    if (!slide || !current) return;
    slide.addEventListener("wheel", onWheel, { passive: false });
    return () => slide.removeEventListener("wheel", onWheel);
  }, [current]);

  return (
    <Box
      ref={slideRef}
      // Las que no se ven quedan fuera del lector de pantalla y del Tab.
      inert={!current}
      aria-hidden={!current || undefined}
      data-photo-slide
      data-zoomed={zoomed || undefined}
      onPointerDown={(event) => (pointerType.current = event.pointerType)}
      onPointerMove={onPointerMove}
      onPointerLeave={() => slideRef.current?.removeAttribute("data-over-photo")}
      onClick={onClick}
      sx={{
        position: "relative",
        flex: "0 0 100%",
        height: "100%",
        overflow: "hidden",
        scrollSnapAlign: "center",
        // Un deslizamiento rápido avanza una sola foto, no se salta ninguna.
        scrollSnapStop: "always",
        // Lupa: con "+" para ampliar; con "-" para regresar.
        "&[data-over-photo]": { cursor: "zoom-in" },
        "&[data-zoomed]": { cursor: "zoom-out" },
        "& img": {
          transition: `transform 180ms ${ENTER_EASING}`,
          "@media (prefers-reduced-motion: reduce)": { transition: "none" },
        },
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
          transform: zoomed ? `scale(${zoom})` : undefined,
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
// detiene en una foto completa) o con las flechas (botones o teclado). En
// escritorio, los datos de la foto van en un panel a la derecha y la foto se
// amplía con clic (lupa), con la rueda o con + y -.
export default function EvidencePhotoViewer({
  photos,
  index,
  onChange,
  sharedTransition = false,
  details,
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
  const [zoom, setZoom] = useState(ZOOM_MIN);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const wide = useMediaQuery((theme: Theme) => theme.breakpoints.up("md"));
  const mouse = useMediaQuery("(pointer: fine)");
  const canShowDetails = !!details && wide;
  const showDetails = canShowDetails && detailsOpen && index !== null;

  // Otra foto o cerrar: la nueva se ve completa.
  const change = (next: number | null) => {
    setZoom(ZOOM_MIN);
    onChange(next);
  };

  // Lanzar la foto hacia arriba o abajo cierra el visor (fling).
  useFlingToDismiss(strip, {
    backdrop: () => viewerRef.current,
    onDismiss: () => change(null),
  });

  const go = (step: number) => {
    if (index === null) return;
    change((index + step + photos.length) % photos.length);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "+" || event.key === "=") setZoom(stepZoom(zoom, 1));
    if (event.key === "-") setZoom(stepZoom(zoom, -1));
    if (event.key === "0") setZoom(ZOOM_MIN);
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

  // Al mostrar u ocultar los detalles (o cambiar el tamaño de la ventana) la
  // tira cambia de ancho: sigue en la misma foto.
  useEffect(() => {
    if (!strip) return;
    const observer = new ResizeObserver(() => {
      if (shownRef.current !== null) strip.scrollLeft = shownRef.current * strip.clientWidth;
    });
    observer.observe(strip);
    return () => observer.disconnect();
  }, [strip]);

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
    change(settled);
  };

  return (
    <Dialog
      fullScreen
      open={!!photo}
      // Ampliada, Escape primero la regresa a su tamaño; otro Escape cierra.
      onClose={(_event, reason) =>
        reason === "escapeKeyDown" && zoom > ZOOM_MIN ? setZoom(ZOOM_MIN) : change(null)
      }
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
          display: "flex",
          width: "100vw",
          height: "100dvh",
          backgroundColor: "black",
        }}
      >
        <Box sx={{ position: "relative", flex: 1, minWidth: 0, height: "100%" }}>
          <IconButton
            onClick={() => change(null)}
            sx={{ ...overlayButtonSx, top: 12, right: 12 }}
            aria-label="Cerrar imagen"
          >
            <CloseIcon />
          </IconButton>

          {canShowDetails && (
            <Tooltip title={detailsOpen ? "Ocultar detalles" : "Mostrar detalles"}>
              <IconButton
                onClick={() => setDetailsOpen(!detailsOpen)}
                aria-pressed={detailsOpen}
                aria-label="Detalles del hallazgo"
                data-dd-action-name="Visor de fotos: mostrar u ocultar detalles"
                sx={{ ...overlayButtonSx, top: 12, right: 64 }}
              >
                <InfoOutlinedIcon />
              </IconButton>
            </Tooltip>
          )}

          {photo && (
            <Typography
              id={titleId}
              variant="subtitle1"
              sx={{
                position: "absolute",
                top: 18,
                left: 18,
                right: canShowDetails ? 124 : 72,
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

          {/* Con mouse: el zoom también con botones (y su porcentaje). Con
              el dedo se usa el pellizco. */}
          {mouse && photo && (
            <Box
              component="fieldset"
              aria-label="Zoom de la foto"
              sx={{
                m: 0,
                border: 0,
                minWidth: 0,
                position: "absolute",
                zIndex: 2,
                bottom: 16,
                left: "50%",
                transform: "translateX(-50%)",
                display: "flex",
                alignItems: "center",
                gap: 0.5,
                px: 0.5,
                borderRadius: 999,
                color: "common.white",
                backgroundColor: "rgba(0, 0, 0, 0.6)",
              }}
            >
              <IconButton
                size="small"
                color="inherit"
                onClick={() => setZoom(stepZoom(zoom, -1))}
                disabled={zoom <= ZOOM_MIN}
                aria-label="Alejar"
                sx={{ "&.Mui-disabled": { color: "rgba(255, 255, 255, 0.38)" } }}
              >
                <ZoomOutIcon fontSize="small" />
              </IconButton>
              <Box
                component="button"
                type="button"
                onClick={() => setZoom(ZOOM_MIN)}
                aria-label={`Zoom ${zoomPercent(zoom)}. Ver completa`}
                data-photo-zoom
                sx={{
                  minWidth: 56,
                  border: 0,
                  background: "none",
                  color: "inherit",
                  font: "inherit",
                  fontSize: 13,
                  fontVariantNumeric: "tabular-nums",
                  cursor: zoom > ZOOM_MIN ? "pointer" : "default",
                }}
              >
                {zoomPercent(zoom)}
              </Box>
              <IconButton
                size="small"
                color="inherit"
                onClick={() => setZoom(stepZoom(zoom, 1))}
                disabled={zoom >= ZOOM_MAX}
                aria-label="Acercar"
                sx={{ "&.Mui-disabled": { color: "rgba(255, 255, 255, 0.38)" } }}
              >
                <ZoomInIcon fontSize="small" />
              </IconButton>
            </Box>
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
              // Ampliada, el gesto de lado no cambia de foto.
              overflowX: hasMany && zoom === ZOOM_MIN ? "auto" : "hidden",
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
              <PhotoSlide
                key={item.src}
                photo={item}
                current={itemIndex === index}
                zoom={zoom}
                onZoom={setZoom}
              />
            ))}
          </Box>
        </Box>

        {showDetails && (
          <ThemeProvider theme={darkPanelTheme()}>
            <Box
              component="aside"
              aria-label="Detalles del hallazgo"
              sx={{
                width: PHOTO_DETAILS_WIDTH,
                flexShrink: 0,
                height: "100%",
                overflowY: "auto",
                p: 3,
                color: "text.primary",
                backgroundColor: "background.paper",
                backgroundImage: "none",
                borderLeft: 1,
                borderColor: "divider",
              }}
            >
              {details(index)}
            </Box>
          </ThemeProvider>
        )}
      </Box>
    </Dialog>
  );
}
