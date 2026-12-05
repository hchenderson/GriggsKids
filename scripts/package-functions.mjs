import assert from "node:assert/strict";
import { copyFile, lstat, mkdir, readdir, readFile, unlink } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const json = async (path) => JSON.parse(await readFile(join(root, path), "utf8"));
const source = await json("functions/package.json");
const deployment = await json("deployment/functions/package.json");
const domain = await json("packages/domain/package.json");
const packagedDomain = await json("deployment/functions/domain/package.json");

// Keep the upload independent of root workspace links and private npm registries.
assert.deepEqual(deployment.dependencies, {
  ...source.dependencies,
  "@griggs-kids/domain": "file:domain"
}, "Deployment dependencies must match the Functions workspace.");
assert.deepEqual(deployment.overrides, (await json("package.json")).overrides,
  "Deployment must retain the reviewed dependency security overrides.");
for (const key of ["name", "version", "private", "type", "main", "types", "exports", "files", "dependencies"]) {
  assert.deepEqual(packagedDomain[key], domain[key], `Packaged domain ${key} is stale.`);
}
assert.deepEqual(deployment.engines, source.engines);
assert.equal(deployment.main, source.main);
assert.equal(deployment.type, source.type);

async function filesIn(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    assert(!entry.isSymbolicLink(), "Generated deployment input cannot contain symbolic links.");
    if (entry.isDirectory()) files.push(...await filesIn(path));
    else {
      assert(entry.isFile(), "Unexpected generated input type.");
      // Source maps are intentionally not uploaded. No .env, fixtures or keys.
      assert(/\.(js|d\.ts|js\.map|d\.ts\.map)$/.test(entry.name), "Unexpected generated input extension.");
      files.push(path);
    }
  }
  return files;
}

for (const [input, output] of [
  ["functions/lib", "deployment/functions/lib"],
  ["packages/domain/dist", "deployment/functions/domain/dist"]
]) {
  const from = join(root, input);
  const to = join(root, output);
  const inputs = await filesIn(from);
  await mkdir(to, { recursive: true });
  assert((await lstat(to)).isDirectory() && !(await lstat(to)).isSymbolicLink());
  // Only remove compiler-generated files in these two exact artifact directories.
  // Refuse unknown files rather than silently deleting or uploading them.
  for (const oldFile of await filesIn(to)) await unlink(oldFile);
  // Older local builds may retain test output after tsconfig exclusion changes.
  // Never ship tests/fixtures or source maps in the independent runtime artifact.
  for (const path of inputs.filter((file) => !file.endsWith(".map") && !/\.(test|spec)\.(js|d\.ts)$/.test(file))) {
    const target = join(to, path.slice(from.length + 1));
    await mkdir(dirname(target), { recursive: true });
    await copyFile(path, target);
  }
}
console.log("Prepared isolated Functions upload with the local domain package; no source maps or environment files copied.");
