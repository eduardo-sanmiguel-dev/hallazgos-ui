import { afterEach, describe, expect, test } from "vite-plus/test";
import { execFile, spawnSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

import { SECURITY_HEADERS_FILE, securityHeaders } from "../../scripts/csp.mjs";

// Cabeceras de seguridad en el deploy (scripts/deploy-production.sh) y en el
// servidor (scripts/serve.mjs): sin CSP no se publica ni se sirve producción.

const run = promisify(execFile);
const uname = spawnSync("bash", ["-c", "uname -s"], { encoding: "utf8" });
const bashUsable =
  uname.status === 0 && (process.platform !== "win32" || /MINGW|MSYS/.test(uname.stdout));
const curlUsable = spawnSync("bash", ["-c", "command -v curl"]).status === 0;

const posix = (path: string) => path.replace(/\\/g, "/");
const script = posix(resolve("scripts/deploy-production.sh"));

/** Carga el script sin desplegar y llama a una función; true si termina en 0. */
const deployFunction = async (call: string, ...args: string[]) => {
  try {
    await run("bash", ["-c", `source "$1"; shift; ${call} "$@"`, "prueba", script, ...args]);
    return true;
  } catch {
    return false;
  }
};

const dirs: string[] = [];
const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const releaseWith = async (headers: string | null) => {
  const release = await mkdtemp(join(tmpdir(), "hallazgos-deploy-headers-"));
  dirs.push(release);
  await mkdir(join(release, "dist"));
  if (headers !== null) await writeFile(join(release, "dist", SECURITY_HEADERS_FILE), headers);
  return release;
};

describe.skipIf(!bashUsable)("deploy: cabeceras del build", () => {
  test("acepta el archivo que genera el build", async () => {
    const release = await releaseWith(
      JSON.stringify(securityHeaders({ apiOrigin: "https://api.example.test" })),
    );
    expect(await deployFunction("headers_file_ok", posix(release))).toBe(true);
  });

  test("rechaza un build sin el archivo, inválido o sin CSP", async () => {
    for (const headers of [null, "no es json", JSON.stringify({ "X-Frame-Options": "DENY" })]) {
      const release = await releaseWith(headers);
      expect(await deployFunction("headers_file_ok", posix(release)), String(headers)).toBe(false);
    }
  });
});

describe.skipIf(!bashUsable || !curlUsable)("deploy: CSP en la respuesta", () => {
  const serve = async (headers: Record<string, string>) => {
    const server = createServer((_request, response) => {
      response.writeHead(200, headers);
      response.end("ok");
    });
    servers.push(server);
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const address = server.address();
    return `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  };

  test("pasa si la página responde con CSP", async () => {
    const url = await serve({ "Content-Security-Policy": "default-src 'self'; script-src 'self'" });
    expect(await deployFunction("serves_csp", url)).toBe(true);
  });

  test("falla si la página responde sin CSP", async () => {
    const url = await serve({ "X-Frame-Options": "DENY" });
    expect(await deployFunction("serves_csp", url)).toBe(false);
  });
});

describe("serve.mjs en producción", () => {
  test("no arranca sin security-headers.json (antes servía sin CSP)", async () => {
    const dist = await releaseWith(null);
    await writeFile(join(dist, "dist", "index.html"), "<div id=root></div>");
    const result = spawnSync(process.execPath, [resolve("scripts/serve.mjs")], {
      env: {
        ...process.env,
        NODE_ENV: "production",
        UI_DIST_DIR: join(dist, "dist"),
        PORT: "0",
        HOST: "127.0.0.1",
      },
      encoding: "utf8",
      timeout: 10_000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("no se inicia el servidor");
  });
});
