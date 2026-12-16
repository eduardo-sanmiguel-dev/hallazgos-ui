import { ReactNode, useEffect, useState } from "react";

import { useQuery } from "@tanstack/react-query";

import { AppBar as MuiAppBar, AppBarProps as MuiAppBarProps } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import { CssBaseline } from "@mui/material";
import { IconButton } from "@mui/material";
import { Typography } from "@mui/material";
import { Container } from "@mui/material";
import MenuIcon from "@mui/icons-material/Menu";
import { styled } from "@mui/material/styles";
import { Drawer as MuiDrawer } from "@mui/material";
import { SwipeableDrawer } from "@mui/material";
import { Toolbar } from "@mui/material";
import { Divider } from "@mui/material";
import { Box } from "@mui/material";
import { useMediaQuery } from "@mui/material";

import Image from "@shared/components/AppImage";

import { MainListItems } from "@shared/components/menu";
import HeaderUserMenu from "@shared/components/HeaderUserMenu";
import Copyright from "@shared/components/Copyright";
import ThemeSelector from "@shared/components/ThemeSelector";
import RouteAccessGuard from "@shared/components/RouteAccessGuard";
import PageEnter from "@shared/components/PageEnter";
import MobileBottomNav from "@shared/components/MobileBottomNav";
import ScrollTopButton from "@shared/components/ScrollTopButton";
import SessionEndedDialog from "@shared/components/SessionEndedDialog";
import { purgeExpiredDrafts } from "@shared/drafts/draftStore";
import { NO_EVIDENCE_PERMISSIONS, useUserSessionStore } from "@store";
import { useThemePreference } from "../ThemePreferenceProvider";
import { UsersService } from "@services/users.service";
import { isSessionEnded, SESSION_ENDED_EVENT } from "@services/sessionEvents";

// Ancho suficiente para que ninguna etiqueta del menú se corte.
const drawerWidth: number = 300;

interface AppBarProps extends MuiAppBarProps {
  open?: boolean;
}

const AppBar = styled(MuiAppBar, {
  shouldForwardProp: (prop) => prop !== "open",
})<AppBarProps>(({ theme, open }) => ({
  zIndex: theme.zIndex.drawer + 1,
  // Superficie neutra con borde: el color queda para la marca y las acciones.
  backgroundColor: theme.palette.background.paper,
  backgroundImage: "none",
  color: theme.palette.text.primary,
  boxShadow: "none",
  borderBottom: `1px solid ${theme.palette.divider}`,
  transition: theme.transitions.create(["width", "margin"], {
    easing: theme.transitions.easing.sharp,
    duration: theme.transitions.duration.leavingScreen,
  }),
  ...(open && {
    marginLeft: drawerWidth,
    width: `calc(100% - ${drawerWidth}px)`,
    transition: theme.transitions.create(["width", "margin"], {
      easing: theme.transitions.easing.sharp,
      duration: theme.transitions.duration.enteringScreen,
    }),
  }),
}));

const Drawer = styled(MuiDrawer, {
  shouldForwardProp: (prop) => prop !== "open",
})(({ theme, open }) => ({
  "& .MuiDrawer-paper": {
    position: "relative",
    whiteSpace: "nowrap",
    width: drawerWidth,
    height: "100%",
    // La lista hace scroll por su cuenta y el pie queda fijo al fondo.
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    transition: theme.transitions.create("width", {
      easing: theme.transitions.easing.sharp,
      duration: theme.transitions.duration.enteringScreen,
    }),
    boxSizing: "border-box",
    ...(!open && {
      overflowX: "hidden",
      transition: theme.transitions.create("width", {
        easing: theme.transitions.easing.sharp,
        duration: theme.transitions.duration.leavingScreen,
      }),
      width: theme.spacing(7),
      [theme.breakpoints.up("sm")]: {
        width: theme.spacing(9),
      },
    }),
  },
}));

// Marca: logo y nombre del producto. En modo oscuro el logo va en blanco
// monocromo; sus partes grises no se distinguen sobre fondo oscuro.
function Brand() {
  const theme = useTheme();

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1.5,
        minWidth: 0,
      }}
    >
      <Image
        src="/images/logo-superior.webp"
        alt="Hada International"
        width={61}
        height={36}
        priority
        style={{
          height: 36,
          width: "auto",
          ...(theme.palette.mode === "dark" && {
            filter: "brightness(0) invert(1)",
            opacity: 0.92,
          }),
        }}
      />
      <Divider
        orientation="vertical"
        flexItem
        sx={{ my: 1.5, display: { xs: "none", sm: "block" } }}
      />
      <Typography
        component="p"
        noWrap
        sx={{
          display: { xs: "none", sm: "block" },
          fontWeight: 700,
          fontSize: "1.0625rem",
          letterSpacing: "0.01em",
        }}
      >
        ComportArte
      </Typography>
    </Box>
  );
}

export default function MainLayout({ children }: { children: ReactNode }) {
  const { preference, changePreference } = useThemePreference();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const userId = useUserSessionStore((state) => state.id);
  const setSession = useUserSessionStore((state) => state.setSession);
  const [sessionEnded, setSessionEnded] = useState(isSessionEnded);

  useEffect(() => {
    const onSessionEnded = () => setSessionEnded(true);
    window.addEventListener(SESSION_ENDED_EVENT, onSessionEnded);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, onSessionEnded);
  }, []);

  // Usuario en sesión: se pide al entrar (sin sesión en el store). Si ya se
  // detectó sesión vencida, no se vuelve a consultar (evita un 401 redundante).
  // Sin caché (gcTime 0): tras cerrar sesión y entrar con otra cuenta nunca se reusa.
  const { data: currentUser } = useQuery({
    queryKey: ["current-user"],
    queryFn: ({ signal }) => UsersService.getInformationCurrentUser(signal),
    enabled: !userId && !sessionEnded,
    staleTime: 0,
    gcTime: 0,
  });

  useEffect(() => {
    if (userId || !currentUser) return;
    const { manufacturingPlants } = currentUser;
    setSession({
      ...currentUser,
      evidencePermissions: currentUser.evidencePermissions ?? NO_EVIDENCE_PERMISSIONS,
      manufacturingPlantsCurrent:
        manufacturingPlants.length === 1 ? [manufacturingPlants[0].id] : [],
    });
  }, [userId, currentUser, setSession]);

  const [scrollTarget, setScrollTarget] = useState<HTMLElement | null>(null);

  // Borradores locales de más de 7 días, de cualquier usuario del
  // dispositivo, al abrir la app.
  useEffect(() => {
    void purgeExpiredDrafts();
  }, []);

  // En móvil y tablet el menú es temporal (se superpone al contenido).
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const expanded = isMobile || open;

  const toggleDrawer = () => {
    if (isMobile) {
      setMobileOpen((prev) => !prev);
    } else {
      setOpen((prev) => !prev);
    }
  };

  const closeMobileDrawer = () => {
    if (isMobile) setMobileOpen(false);
  };

  const drawerContent = (
    <>
      <Toolbar
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: expanded ? "space-between" : "flex-end",
          gap: 1,
          px: [2, 2, 2],
          flexShrink: 0,
        }}
      >
        {expanded && <Brand />}
        <IconButton
          onClick={toggleDrawer}
          aria-label="Cerrar menú"
          sx={{ color: "text.secondary" }}
        >
          <ChevronLeftIcon />
        </IconButton>
      </Toolbar>
      <Divider />
      <Box
        sx={(theme) => ({
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          overflowX: "hidden",
          // Las últimas opciones no quedan detrás de los botones del sistema.
          pb: "env(safe-area-inset-bottom, 0px)",
          scrollbarWidth: "thin",
          scrollbarColor: `${alpha(theme.palette.text.primary, 0.2)} transparent`,
          "&::-webkit-scrollbar": { width: 6 },
          "&::-webkit-scrollbar-thumb": {
            backgroundColor: alpha(theme.palette.text.primary, 0.2),
            borderRadius: 3,
          },
        })}
      >
        <MainListItems expanded={expanded} onNavigate={closeMobileDrawer} />
      </Box>
    </>
  );

  return (
    <Box
      sx={{
        display: "flex",
        height: "100dvh",
        overflow: "hidden",
        // Scrollbars y controles nativos acordes al modo (se hereda).
        colorScheme: theme.palette.mode,
      }}
    >
      <CssBaseline />
      <Box
        component="a"
        href="#contenido"
        sx={(theme) => ({
          position: "absolute",
          left: 8,
          top: -64,
          zIndex: theme.zIndex.tooltip,
          px: 2,
          py: 1,
          borderRadius: `${theme.tokens.radius.md}px`,
          backgroundColor: "background.paper",
          color: "text.primary",
          boxShadow: 3,
          textDecoration: "none",
          fontWeight: 700,
          "&:focus": { top: 8 },
        })}
      >
        Saltar al contenido
      </Box>
      <AppBar position="absolute" open={open && !isMobile}>
        <Toolbar sx={{ gap: 1, px: { xs: 1.5, sm: 2.5 } }}>
          <IconButton
            edge="start"
            aria-label="Abrir menú"
            onClick={toggleDrawer}
            sx={{
              color: "text.secondary",
              ...(open && !isMobile && { display: "none" }),
            }}
          >
            <MenuIcon />
          </IconButton>
          {/* Con el menú lateral abierto la marca vive arriba del menú. */}
          {!(open && !isMobile) && <Brand />}
          <Box sx={{ flexGrow: 1 }} />
          <ThemeSelector value={preference} onChange={changePreference} />
          <Divider orientation="vertical" flexItem sx={{ my: 1.5, mx: 0.5 }} />
          <HeaderUserMenu />
        </Toolbar>
      </AppBar>
      {isMobile ? (
        // Fling: el menú sigue al dedo y, soltado con impulso hacia la
        // izquierda, sale volando aunque no haya llegado a la mitad (antes
        // solo se cerraba con la X o tocando fuera). No se abre desde el
        // borde: ahí el gesto es "atrás" del sistema (iOS, Android, Chrome).
        <SwipeableDrawer
          variant="temporary"
          open={mobileOpen}
          onOpen={() => setMobileOpen(true)}
          onClose={closeMobileDrawer}
          disableSwipeToOpen
          keepMounted
          slotProps={{
            paper: {
              sx: {
                width: drawerWidth,
                maxWidth: "85vw",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
              },
            },
          }}
        >
          {drawerContent}
        </SwipeableDrawer>
      ) : (
        <Drawer variant="permanent" open={open}>
          {drawerContent}
        </Drawer>
      )}
      <Box
        component="main"
        id="contenido"
        ref={setScrollTarget}
        tabIndex={-1}
        sx={{
          "&:focus": { outline: "none" },
          backgroundColor: (theme) =>
            ({
              light: theme.palette.grey[100],
              dark: theme.palette.grey[900],
            })[theme.appTheme],
          flexGrow: 1,
          height: "100dvh",
          overflow: "auto",
          // Lo último de la página se puede desplazar por encima de los
          // botones del sistema; el fondo del tema queda debajo de ellos.
          pb: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        {/* Ocupa al menos el alto visible: en páginas cortas el contenido
            crece y el Copyright queda al fondo, no pegado al formulario. */}
        <Box sx={{ minHeight: "100%", display: "flex", flexDirection: "column" }}>
          <Toolbar sx={{ flexShrink: 0 }} />
          <Container
            maxWidth={false}
            sx={{
              mt: 4,
              mb: 4,
              flexGrow: 1,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <PageEnter>
              <RouteAccessGuard>{children}</RouteAccessGuard>
            </PageEnter>
            <Copyright />
          </Container>
          <MobileBottomNav />
        </Box>
        <ScrollTopButton target={scrollTarget} />
        <SessionEndedDialog />
      </Box>
    </Box>
  );
}
