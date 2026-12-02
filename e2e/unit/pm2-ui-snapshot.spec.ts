import { expect, test } from "vite-plus/test";
import { spawnSync } from "node:child_process";

function snapshot(processes: unknown[]) {
  const result = spawnSync(process.execPath, ["scripts/pm2-ui-snapshot.mjs"], {
    input: JSON.stringify(processes),
    encoding: "utf8",
  });
  expect(result.status, result.stderr).toBe(0);
  return JSON.parse(result.stdout);
}
const release = "/home/eduardo/hallazgos-ui-releases/20261201-224307-f4f20eb72694";
const ui = {
  name: "ui-comp",
  pm2_env: {
    namespace: "comportarte",
    pm_cwd: release,
    pm_exec_path: `${release}/scripts/serve.mjs`,
    args: [],
    exec_interpreter: "/usr/bin/node",
    NODE_ENV: "production",
    PORT: 3000,
    DATABASE_PASSWORD: "must-not-be-copied",
  },
};
test("la recuperación incluye solo la UI y las variables necesarias", () => {
  const { apps } = snapshot([{ name: "api-comp", pm2_env: { DATABASE_PASSWORD: "private" } }, ui]);
  expect(apps).toHaveLength(1);
  expect(apps[0]).toMatchObject({
    name: "ui-comp",
    namespace: "comportarte",
    cwd: release,
    script: ui.pm2_env.pm_exec_path,
    args: [],
  });
  expect(apps[0].env).toEqual({ NODE_ENV: "production", PORT: 3000 });
  expect(JSON.stringify(apps)).not.toContain("must-not-be-copied");
});
test("nunca restaura el servidor Next anterior a serve.mjs", () => {
  const next = {
    name: "ui-comp",
    pm2_env: {
      ...ui.pm2_env,
      pm_cwd: "/home/eduardo/hallazgos-ui",
      pm_exec_path: "/home/eduardo/hallazgos-ui/node_modules/next/dist/bin/next",
      args: ["start", "-p", "3000"],
    },
  };
  expect(snapshot([next])).toEqual({ apps: [] });
});
test("una instalación sin UI previa produce una configuración vacía", () => {
  expect(snapshot([])).toEqual({ apps: [] });
});
