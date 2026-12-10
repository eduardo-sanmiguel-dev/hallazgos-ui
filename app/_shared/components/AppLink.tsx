import { forwardRef, type AnchorHTMLAttributes } from "react";
import { Link } from "react-router-dom";

import { preloadRoute } from "@shared/utils/routePreload";

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

// Keeps real anchors (copy/open in another tab) and MUI's href contract.
const AppLink = forwardRef<HTMLAnchorElement, Props>(function AppLink(
  { href, children, onPointerEnter, onFocus, onTouchStart, ...props },
  ref,
) {
  if (!href.startsWith("/") || href.startsWith("//")) {
    return (
      <a ref={ref} href={href} {...props}>
        {children}
      </a>
    );
  }
  // Su pantalla se descarga en cuanto hay intención de abrirla.
  return (
    <Link
      ref={ref}
      to={href}
      onPointerEnter={(event) => {
        preloadRoute(href);
        onPointerEnter?.(event);
      }}
      onFocus={(event) => {
        preloadRoute(href);
        onFocus?.(event);
      }}
      onTouchStart={(event) => {
        preloadRoute(href);
        onTouchStart?.(event);
      }}
      {...props}
    >
      {children}
    </Link>
  );
});
export default AppLink;
