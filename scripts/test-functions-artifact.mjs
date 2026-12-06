import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdtemp, readdir, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const artifact = join(root, "deployment/functions");
const directory = await mkdtemp(join(tmpdir(), "griggs-functions-artifact-"));
const run = (command, args) => {
  const result = spawnSync(command, args, {
    cwd: directory,
    env: { ...process.env, FUNCTIONS_EMULATOR: "false", GCLOUD_PROJECT: "demo-griggs-kids-artifact-test" },
    stdio: "inherit"
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${command} failed for the isolated artifact.`);
};

try {
  // Explicit upload allowlist; never copy .env, .secret.local or workspace modules.
  for (const path of [".npmrc", "package.json", "package-lock.json", "lib", "domain/package.json", "domain/dist"]) {
    await cp(join(artifact, path), join(directory, path), { recursive: true });
  }
  for (const path of await readdir(directory, { recursive: true })) {
    assert(!/\.(test|spec)\.|\.map$|(^|\/)\.env|\.secret\.local$/.test(path),
      "Tests, source maps and environment/secret files must not enter the runtime upload.");
  }
  run("npm", ["ci", "--omit=dev", "--ignore-scripts", "--workspaces=false", "--no-fund"]);
  run("npm", ["audit", "--omit=dev", "--audit-level=high", "--workspaces=false"]);
  const localDomain = await realpath(join(directory, "node_modules/@griggs-kids/domain"));
  assert(localDomain.startsWith(`${await realpath(directory)}/`), "Domain escaped the upload boundary.");
  run(process.execPath, ["--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    delete process.env.GCLOUD_PROJECT;
    await assert.rejects(() => import('./lib/index.js'), /explicit valid Firebase runtime project/);
    console.log('Missing runtime project fails closed before endpoint construction.');
  `]);
  const source = await readFile(join(root, "functions/src/index.ts"), "utf8");
  const expected = [...source.matchAll(/export\s*\{([^}]+)\}/g)]
    .flatMap((match) => match[1].split(",").map((name) => name.trim()).filter(Boolean)).sort();
  run(process.execPath, ["--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import { createRequire } from 'node:module';
    const require = createRequire(import.meta.url);
    const sdkRequire = createRequire(require.resolve('firebase-functions'));
    const express = sdkRequire('express');
    const functions = await import('./lib/index.js');
    assert.deepEqual(Object.keys(functions).sort(), ${JSON.stringify(expected)});
    let protectedCallables = 0;
    const secretFunctions = new Set(['issuePickupCredential', 'verifyPickupCredential', 'replacePickupCredential']);
    for (const [name, fn] of Object.entries(functions)) {
      assert(fn.__endpoint, name + ' lacks a deployable endpoint');
      assert.equal(fn.__endpoint.platform, 'gcfv2');
      assert.equal(fn.__endpoint.minInstances, 0);
      assert.equal(fn.__endpoint.maxInstances, name === 'expirePickupCredentials' ? 1 : 3);
      assert.equal(fn.__endpoint.concurrency, 40);
      assert.equal(fn.__endpoint.timeoutSeconds, 60);
      assert.equal(fn.__endpoint.availableMemoryMb, 512);
      assert.deepEqual(fn.__endpoint.region, ['us-central1']);
      assert.equal(fn.__endpoint.serviceAccountEmail, (secretFunctions.has(name) ? 'griggs-pickup@' : 'griggs-functions@') + 'demo-griggs-kids-artifact-test.iam.gserviceaccount.com',
        name + ' must not inherit the default privileged service account');
      assert.deepEqual((fn.__endpoint.secretEnvironmentVariables ?? []).map(secret => secret.key),
        secretFunctions.has(name) ? ['PICKUP_TOKEN_PEPPER'] : [], name + ' has unexpected secret access');
      if (fn.__endpoint.callableTrigger) {
        protectedCallables++;
        await assert.rejects(
          () => fn.run({ data: {}, auth: { uid: 'synthetic-replay-test', token: { email_verified: true } }, app: { alreadyConsumed: true } }),
          error => error.code === 'unauthenticated' && error.message.includes('attestation was already used'),
          name + ' must reject replay before parsing or database access'
        );
      }
    }
    // App Check enforcement is runtime middleware, not an endpoint manifest field.
    // Exercise the actual packaged wrappers with missing/invalid attestation.
    const app = express();
    app.use(express.json());
    for (const [name, fn] of Object.entries(functions)) {
      if (fn.__endpoint.callableTrigger) app.post('/' + name, fn);
    }
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
    try {
      for (const [name, fn] of Object.entries(functions)) {
        if (!fn.__endpoint.callableTrigger) continue;
        for (const attestation of [null, 'invalid-synthetic-attestation']) {
          const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + name, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(attestation ? { 'X-Firebase-AppCheck': attestation } : {}) },
            body: JSON.stringify({ data: {} })
          });
          assert.equal(response.status, 401, name + ' accepted missing/invalid App Check');
          assert.deepEqual(await response.json(), { error: { message: 'Unauthenticated', status: 'UNAUTHENTICATED' } });
        }
      }
    } finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
    console.log('All ' + Object.keys(functions).length + ' Functions load outside the workspace; ' + protectedCallables + ' callable replay/missing/invalid attestation checks passed.');
  `]);
} finally {
  // Only this mkdtemp-created test installation is disposable.
  await rm(directory, { recursive: true, force: true });
}
