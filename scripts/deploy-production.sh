#!/usr/bin/env bash
# Build an immutable release before changing the active UI process.
APP_DIR="$HOME/hallazgos-ui"
RELEASES_DIR="$HOME/hallazgos-ui-releases"
STATE_DIR="$HOME/.local/state/hallazgos"
UI_URL="${UI_URL:-http://127.0.0.1:3000}"
PUBLIC_UI_URL="${PUBLIC_UI_URL:-https://comportarte.com}"
PM2_NAME="ui-comp"
# nginx entrega /assets/ desde aquí (deploy/nginx-ui.conf). Se crea una vez
# con sudo; sin ella, Node sigue sirviendo los assets.
ASSETS_DIR="${UI_ASSETS_DIR:-/var/www/comportarte-ui}"
# Días que se conservan assets de versiones anteriores (pestañas abiertas).
ASSETS_KEEP_DAYS="${UI_ASSETS_KEEP_DAYS:-30}"
# Releases que se conservan para rollback. Cada uno trae su node_modules
# (~760 MB); sin poda llenaron 44 GB en un mes.
RELEASES_KEEP="${UI_RELEASES_KEEP:-5}"
RELEASE=""
METADATA=""
SWITCHED=0
PREVIOUS_VERSION=""

version_matches() {
  local base="$1" expected="$2" actual
  actual=$(curl -fsS -m 10 "$base/deployment-version.json" 2>/dev/null) || return 1
  node -e 'try { process.exit(JSON.parse(process.argv[1]).version === process.argv[2] ? 0 : 1) } catch { process.exit(1) }' "$actual" "$expected"
}

# Cabeceras de seguridad: salen de dist/security-headers.json (scripts/csp.mjs)
# y las envía scripts/serve.mjs. Se exigen en el build antes del cambio y en la
# respuesta pública después; nginx no agrega ninguna para "/".
headers_file_ok() {
  node -e 'try { const h = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); process.exit(/script-src/.test(h["Content-Security-Policy"] || "") ? 0 : 1) } catch { process.exit(1) }' "$1/dist/security-headers.json"
}

serves_csp() {
  curl -fsS -m 10 -o /dev/null -D - "$1/" 2>/dev/null | grep -qi '^content-security-policy:.*script-src'
}

# Copia dist/assets (con sus .gz) a la carpeta pública de nginx. Los nombres
# llevan hash: no chocan y los de versiones anteriores se quedan para las
# pestañas abiertas; se borran los que no se publican hace ASSETS_KEEP_DAYS.
publish_assets() {
  local src="$1/dist/assets" dest="$ASSETS_DIR/assets" file name
  if [ ! -d "$ASSETS_DIR" ] || [ ! -w "$ASSETS_DIR" ]; then
    echo "Aviso: $ASSETS_DIR no existe o no se puede escribir; Node sigue sirviendo /assets."
    return 0
  fi
  mkdir -p "$dest"
  # El script corre con umask 077: nginx (www-data) necesita leer y entrar.
  chmod 755 "$dest"
  for file in "$src"/*; do
    [ -f "$file" ] || continue
    name="${file##*/}"
    case "$name" in *.map) continue ;; esac
    # Primero a un temporal: nginx nunca ve un archivo a medias.
    if [ ! -e "$dest/$name" ]; then
      cp "$file" "$dest/.$name.tmp"
      chmod 644 "$dest/.$name.tmp"
      mv -f "$dest/.$name.tmp" "$dest/$name"
    fi
    touch "$dest/$name"
  done
  find "$dest" -type f -mtime +"$ASSETS_KEEP_DAYS" -delete
  echo "Assets publicados en $dest"
}

# Borra los releases más viejos y deja los RELEASES_KEEP más recientes (los
# nombres empiezan con la fecha UTC, así que el orden alfabético es el
# cronológico). Nunca borra el release activo ni el que se pasa como $1.
prune_releases() {
  local keep_also="$1" active="" dir name
  [[ "$RELEASES_KEEP" =~ ^[0-9]+$ ]] && [ "$RELEASES_KEEP" -ge 2 ] || { echo "Aviso: UI_RELEASES_KEEP inválido; no se podan releases."; return 0; }
  [ -f "$STATE_DIR/ui-current-release" ] && active=$(cat "$STATE_DIR/ui-current-release")
  while IFS= read -r name; do
    dir="$RELEASES_DIR/$name"
    [ "$dir" = "$active" ] || [ "$dir" = "$keep_also" ] && continue
    rm -rf -- "$dir" "$STATE_DIR/ui-release-metadata/$name"
    echo "Release eliminado: $name"
  done < <(find "$RELEASES_DIR" -mindepth 1 -maxdepth 1 -type d -name '20[0-9][0-9][01][0-9][0-3][0-9]-*' -printf '%f\n' | sort | head -n -"$RELEASES_KEEP")
}

restore_previous() {
  echo "Restaurando únicamente la UI anterior..." >&2
  pm2 delete "$PM2_NAME" >/dev/null 2>&1 || true
  local restored=0 previous="" i
  if node -e 'process.exit(require(process.argv[1]).apps.length ? 0 : 1)' "$METADATA/previous-pm2.json"; then
    pm2 start "$METADATA/previous-pm2.json" --only "$PM2_NAME" --update-env
    pm2 save
    restored=1
  fi
  if [ -f "$METADATA/previous-ui-version.json" ]; then
    previous=$(node -p 'require(process.argv[1]).version' "$METADATA/previous-ui-version.json" 2>/dev/null || true)
    cp "$METADATA/previous-ui-version.json" "$STATE_DIR/ui-version.json.tmp"
    mv "$STATE_DIR/ui-version.json.tmp" "$STATE_DIR/ui-version.json"
  fi
  [ "$restored" = 1 ] || { echo "ERROR: no había una UI anterior que restaurar." >&2; return 1; }
  # La UI restaurada también se verifica: un rollback roto no debe pasar como OK.
  [ -n "$previous" ] || { echo "UI anterior iniciada; sin versión registrada para verificarla." >&2; return 0; }
  for i in $(seq 1 20); do
    if version_matches "$UI_URL" "$previous" && serves_csp "$UI_URL"; then
      echo "UI anterior restaurada y verificada (versión $previous)." >&2
      return 0
    fi
    sleep 1
  done
  echo "ERROR: la UI restaurada no responde con la versión $previous y su CSP." >&2
  return 1
}

on_error() {
  local rc=$?
  trap - ERR
  echo "Falló el deploy (código $rc). Release: $RELEASE" >&2
  if [ "$SWITCHED" = 1 ]; then
    restore_previous || echo "ERROR: revisar inmediatamente pm2 logs $PM2_NAME" >&2
  else
    echo "El proceso de producción anterior sigue activo." >&2
  fi
  exit "$rc"
}

main() {
  set -Eeuo pipefail
  umask 077
  mkdir -p "$HOME/deploy-logs" "$RELEASES_DIR" "$STATE_DIR"
  local log="$HOME/deploy-logs/hallazgos-ui-$(date -u +%Y%m%d-%H%M%S).log"
  exec > >(tee -a "$log") 2>&1
  if [ "${UI_DEPLOY_LOCK_HELD:-}" != 1 ]; then
    exec 9> /tmp/hallazgos-ui-deploy.lock
    flock -w 900 9
  fi
  trap on_error ERR
  cd "$APP_DIR"
  git fetch --prune origin
  git reset --hard origin/main
  local commit expected_pnpm active version
  commit=$(git rev-parse HEAD)
  expected_pnpm=$(node -p 'require("./package.json").packageManager.split("@")[1]')
  [ "$(pnpm --version)" = "$expected_pnpm" ] || { echo "Se requiere pnpm $expected_pnpm" >&2; return 1; }

  # A push can trigger GitHub Actions while a manual deploy holds the lock.
  if [ -f "$STATE_DIR/ui-current-release" ]; then
    active=$(cat "$STATE_DIR/ui-current-release")
    if [[ "$active" == "$RELEASES_DIR/"* ]] && [ -f "$active/.release-commit" ] && [ "$(cat "$active/.release-commit")" = "$commit" ]; then
      version=$(node -p 'require(process.argv[1]).version' "$active/dist/deployment-version.json")
      if version_matches "$UI_URL" "$version" && version_matches "$PUBLIC_UI_URL" "$version"; then
        echo "El commit $commit ya está desplegado y verificado. Log: $log"
        return 0
      fi
    fi
  fi

  RELEASE="$RELEASES_DIR/$(date -u +%Y%m%d-%H%M%S)-${commit:0:12}"
  METADATA="$STATE_DIR/ui-release-metadata/${RELEASE##*/}"
  mkdir -p "$RELEASE" "$METADATA"
  git archive HEAD | tar -x -C "$RELEASE"
  printf '%s\n' "$commit" > "$RELEASE/.release-commit"
  local file
  for file in .env .env.local .env.production .env.production.local; do
    if [ -f "$APP_DIR/$file" ]; then cp "$APP_DIR/$file" "$RELEASE/$file"; fi
  done
  pm2 jlist | node "$RELEASE/scripts/pm2-ui-snapshot.mjs" > "$METADATA/previous-pm2.json"
  if [ -f "$STATE_DIR/ui-version.json" ]; then cp "$STATE_DIR/ui-version.json" "$METADATA/previous-ui-version.json"; fi

  cd "$RELEASE"
  # Versión legible: fecha UTC del build + commit (antes un UUID al azar). Es
  # la que ve el usuario en su menú y la que registra RUM. Solo
  # [A-Za-z0-9_-]: la API rechaza otras (deployment-updates.service).
  export VITE_APP_VERSION="$(date -u +%Y%m%d-%H%M)-${commit:0:7}"
  echo "Preparando $commit en $RELEASE (versión $VITE_APP_VERSION); la UI anterior sigue activa."
  env CI=true pnpm install --frozen-lockfile
  pnpm check
  pnpm test
  pnpm build
  version=$(node -p 'require("./dist/deployment-version.json").version')
  # Source maps: fuera de dist antes de publicar (exponían el código fuente) y
  # a OpenObserve para leer los stack traces de RUM. Si la subida falla solo
  # avisa; si quedara algún .map en dist, el deploy se detiene aquí.
  node scripts/upload-sourcemaps.mjs dist "$RELEASE/sourcemaps"
  # Antes del cambio: el HTML nuevo nunca pide assets que nginx aún no tiene.
  publish_assets "$RELEASE"
  headers_file_ok "$RELEASE" || { echo "El build no generó dist/security-headers.json con CSP" >&2; return 1; }

  # PM2 cannot reliably change a Next executable into a different script on reload.
  # Replace only this app after its new release has passed all build checks.
  SWITCHED=1
  if pm2 describe "$PM2_NAME" >/dev/null 2>&1; then pm2 delete "$PM2_NAME"; fi
  pm2 start "$RELEASE/ecosystem.config.js" --only "$PM2_NAME" --update-env
  local ready=0 i
  for i in $(seq 1 20); do
    if version_matches "$UI_URL" "$version" && version_matches "$PUBLIC_UI_URL" "$version"; then ready=1; break; fi
    sleep 1
  done
  [ "$ready" = 1 ] || { echo "La UI nueva no pasó la verificación local/HTTPS" >&2; return 1; }
  serves_csp "$UI_URL" && serves_csp "$PUBLIC_UI_URL" || { echo "La UI nueva responde sin Content-Security-Policy" >&2; return 1; }
  node scripts/publish-ui-version.mjs
  pm2 save
  printf '%s\n' "$RELEASE" > "$STATE_DIR/ui-current-release.tmp"
  mv "$STATE_DIR/ui-current-release.tmp" "$STATE_DIR/ui-current-release"
  SWITCHED=0
  prune_releases "$RELEASE" || echo "Aviso: no se pudieron podar releases viejos."
  echo "Deploy OK: $commit | versión $version | $PUBLIC_UI_URL | log $log"
}

# Solo al ejecutarlo; `source` (pruebas) carga las funciones sin desplegar.
if [ "${BASH_SOURCE[0]}" = "$0" ]; then main "$@"; fi
