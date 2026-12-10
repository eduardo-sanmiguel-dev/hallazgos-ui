import { useEffect, useState } from "react";

import { LinearProgress } from "@mui/material";
import { useNavigation } from "react-router-dom";

// Doherty: mientras se abre una pantalla, la anterior se quedaba quieta y el
// único aviso salía a los 4 s (SlowNavigationNotice). Una barra delgada arriba
// responde desde que tarda; antes de este tiempo no sale, para no parpadear
// en las que abren de inmediato.
export const NAVIGATION_PROGRESS_DELAY_MS = 150;

export default function NavigationProgress() {
  const navigation = useNavigation();
  const pendingKey = navigation.state === "idle" ? undefined : navigation.location?.key;
  const [shownKey, setShownKey] = useState<string>();

  useEffect(() => {
    if (!pendingKey) return;
    const timer = setTimeout(() => setShownKey(pendingKey), NAVIGATION_PROGRESS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pendingKey]);

  if (!pendingKey || shownKey !== pendingKey) return null;

  return (
    <LinearProgress
      aria-label="Abriendo la pantalla"
      sx={(theme) => ({
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: 3,
        zIndex: theme.zIndex.snackbar,
      })}
    />
  );
}
