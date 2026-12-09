import { afterEach, describe, expect, test } from "vite-plus/test";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// prune_releases (scripts/deploy-production.sh): cada deploy deja un release
// con su node_modules; se conservan los más recientes para rollback y nunca el
// activo ni el recién publicado.

// En Windows solo con el bash de Git: el de WSL no ve las rutas de Windows.
const uname = spawnSync("bash", ["-c", "uname -s"], { encoding: "utf8" });
const bashUsable =
  uname.status === 0 && (process.platform !== "win32" || /MINGW|MSYS/.test(uname.stdout));

const posix = (path: string) => path.replace(/\\/g, "/");
const script = posix(resolve("scripts/deploy-production.sh"));

const prune = (root: string, keep: string, keepAlso = "") =>
  spawnSync(
    "bash",
    [
      "-c",
      // $0 distinto de la ruta del script: así `source` no ejecuta main.
      'source "$1"; RELEASES_DIR="$2/releases"; STATE_DIR="$2/state"; RELEASES_KEEP="$3"; prune_releases "$4"',
      "prueba",
      script,
      posix(root),
      keep,
      keepAlso ? `${posix(root)}/releases/${keepAlso}` : "",
    ],
    { encoding: "utf8" },
  );

const names = [
  "20261101-100000-aaaaaaaaaaaa",
  "20261102-100000-bbbbbbbbbbbb",
  "20261103-100000-cccccccccccc",
  "20261104-100000-dddddddddddd",
  "20261105-100000-eeeeeeeeeeee",
];

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const setup = async (active?: string) => {
  const root = await mkdtemp(join(tmpdir(), "hallazgos-deploy-releases-"));
  dirs.push(root);
  for (const name of names) {
    await mkdir(join(root, "releases", name, "node_modules"), { recursive: true });
    await mkdir(join(root, "state", "ui-release-metadata", name), { recursive: true });
  }
  // Algo que no es un release: no se toca.
  await mkdir(join(root, "releases", "otra-carpeta"));
  if (active) {
    await writeFile(
      join(root, "state", "ui-current-release"),
      `${posix(root)}/releases/${active}\n`,
    );
  }
  return root;
};

describe.skipIf(!bashUsable)("prune_releases", () => {
  test("deja los N más recientes y borra los demás con su metadata", async () => {
    const root = await setup(names[4]);

    const result = prune(root, "2");

    expect(result.status, result.stderr).toBe(0);
    expect((await readdir(join(root, "releases"))).sort()).toEqual([
      names[3],
      names[4],
      "otra-carpeta",
    ]);
    expect((await readdir(join(root, "state", "ui-release-metadata"))).sort()).toEqual([
      names[3],
      names[4],
    ]);
  });

  test("nunca borra el release activo ni el indicado aunque sean viejos", async () => {
    const root = await setup(names[0]);

    expect(prune(root, "2", names[1]).status).toBe(0);

    expect((await readdir(join(root, "releases"))).sort()).toEqual([
      names[0],
      names[1],
      names[3],
      names[4],
      "otra-carpeta",
    ]);
  });

  test("con un valor inválido solo avisa y no borra nada", async () => {
    const root = await setup();

    const result = prune(root, "0");

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("no se podan releases");
    expect(await readdir(join(root, "releases"))).toHaveLength(names.length + 1);
  });
});
