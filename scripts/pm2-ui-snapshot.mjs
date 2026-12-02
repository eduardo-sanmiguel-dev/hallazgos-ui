// Configuración de PM2 de la UI activa, para restaurarla si el deploy falla
// (deploy-production.sh restore_previous). Lee `pm2 jlist` por stdin.
let input = "";
for await (const chunk of process.stdin) input += chunk;
const processInfo = JSON.parse(input).find((entry) => entry.name === "ui-comp");
const apps = [];
// El servidor Next anterior a scripts/serve.mjs no se restaura: tenía otra
// dirección de escucha y no enviaba las cabeceras de seguridad.
const isLegacyNext = processInfo?.pm2_env.pm_exec_path?.includes("/node_modules/next/");
if (processInfo && !isLegacyNext) {
  const current = processInfo.pm2_env;
  const env = {};
  for (const key of ["NODE_ENV", "PORT", "HOST", "UI_DIST_DIR"]) {
    if (current[key] !== undefined) env[key] = current[key];
  }
  apps.push({
    name: "ui-comp",
    namespace: current.namespace,
    script: current.pm_exec_path,
    args: current.args ?? [],
    cwd: current.pm_cwd,
    interpreter: current.exec_interpreter,
    exec_mode: "fork",
    instances: 1,
    env,
    max_memory_restart: current.max_memory_restart,
    out_file: current.pm_out_log_path,
    error_file: current.pm_err_log_path,
    merge_logs: true,
    log_date_format: current.log_date_format,
  });
}
process.stdout.write(JSON.stringify({ apps }));
