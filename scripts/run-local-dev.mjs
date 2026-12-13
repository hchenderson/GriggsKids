import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { localProject } from './provision-local-emulator.mjs';

const defaults = { auth: 9099, firestore: 8080, functions: 5001, storage: 9199 };
const overrides = {
  auth: process.env.GRIGGS_LOCAL_AUTH_PORT,
  firestore: process.env.GRIGGS_LOCAL_FIRESTORE_PORT,
  functions: process.env.GRIGGS_LOCAL_FUNCTIONS_PORT,
  storage: process.env.GRIGGS_LOCAL_STORAGE_PORT
};

function requestedPort(name) {
  const raw = overrides[name];
  if (raw === undefined) return defaults[name];
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`GRIGGS_LOCAL_${name.toUpperCase()}_PORT must be an available TCP port between 1024 and 65535.`);
  }
  return port;
}

function portIsFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen({ host: '127.0.0.1', port });
  });
}

function portOwner(port) {
  const result = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpct'], { encoding: 'utf8' });
  const lines = result.stdout?.trim().split('\n').filter(Boolean) ?? [];
  const pid = lines.find((line) => line.startsWith('p'))?.slice(1);
  const command = lines.find((line) => line.startsWith('c'))?.slice(1);
  return pid ? `${command ?? 'process'} PID ${pid}` : 'another process';
}

async function selectPort(name, reservedPorts) {
  const preferred = requestedPort(name);
  for (let port = preferred; port <= preferred + 20; port += 1) {
    if (!reservedPorts.has(port) && await portIsFree(port)) {
      reservedPorts.add(port);
      if (port !== preferred) {
        console.warn(`[local] ${name} port ${preferred} is unavailable (${portOwner(preferred)}); using ${port}.`);
      }
      return port;
    }
  }
  throw new Error(
    `[local] No available ${name} port in ${preferred}-${preferred + 20}. ` +
      `Set GRIGGS_LOCAL_${name.toUpperCase()}_PORT to an available port; no existing process was stopped.`
  );
}

const reservedPorts = new Set();
const ports = {
  auth: await selectPort('auth', reservedPorts),
  firestore: await selectPort('firestore', reservedPorts),
  functions: await selectPort('functions', reservedPorts),
  storage: await selectPort('storage', reservedPorts)
};
const emulatorConfigPath = join(process.cwd(), '.firebase.local.json');
const portManifestPath = join(process.cwd(), '.local-emulator-ports.local');
const firebaseConfig = JSON.parse(await readFile(new URL('../firebase.json', import.meta.url), 'utf8'));
firebaseConfig.functions.source = 'deployment/functions';
firebaseConfig.firestore.rules = 'firestore.rules';
firebaseConfig.firestore.indexes = 'firestore.indexes.json';
firebaseConfig.storage.rules = 'storage.rules';
firebaseConfig.emulators.auth.port = ports.auth;
firebaseConfig.emulators.firestore.port = ports.firestore;
firebaseConfig.emulators.functions.port = ports.functions;
firebaseConfig.emulators.storage.port = ports.storage;
firebaseConfig.emulators.ui.enabled = false;
await writeFile(emulatorConfigPath, JSON.stringify(firebaseConfig, null, 2));
await writeFile(portManifestPath, JSON.stringify({ project: localProject, ports }, null, 2));

const host = (port) => `127.0.0.1:${port}`;
const localEnv = {
  ...process.env,
  GCLOUD_PROJECT: localProject,
  GOOGLE_CLOUD_PROJECT: localProject,
  FIREBASE_AUTH_EMULATOR_HOST: host(ports.auth),
  FIRESTORE_EMULATOR_HOST: host(ports.firestore),
  FIREBASE_STORAGE_EMULATOR_HOST: host(ports.storage),
  FUNCTIONS_EMULATOR: 'true',
  NEXT_PUBLIC_APP_ENV: 'development',
  NEXT_PUBLIC_USE_FIREBASE_EMULATORS: 'true',
  NEXT_PUBLIC_FIREBASE_API_KEY: 'demo-local-api-key',
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${localProject}.firebaseapp.com`,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: localProject,
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${localProject}.firebasestorage.app`,
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '000000000000',
  NEXT_PUBLIC_FIREBASE_APP_ID: '1:000000000000:web:localemulator',
  NEXT_PUBLIC_DEFAULT_ORGANIZATION_ID: 'synthetic-griggs-local',
  NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST: host(ports.auth),
  NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST: host(ports.firestore),
  NEXT_PUBLIC_FUNCTIONS_EMULATOR_HOST: host(ports.functions),
  NEXT_PUBLIC_FIREBASE_VAPID_KEY: ''
};

function waitForPort(port, timeoutMs = 120_000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.createConnection({ host: '127.0.0.1', port });
      socket.once('connect', () => { socket.destroy(); resolve(); });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - started >= timeoutMs) reject(new Error(`Timed out waiting for local emulator port ${port}.`));
        else setTimeout(attempt, 500);
      });
    };
    attempt();
  });
}

function run(command, args, env = localEnv) {
  const result = spawnSync(command, args, { cwd: process.cwd(), env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status ?? 'unknown'}.`);
}

console.log(`[local] demo project ${localProject}; Auth ${ports.auth}, Firestore ${ports.firestore}, Functions ${ports.functions}, Storage ${ports.storage}`);
const emulator = spawn('firebase', [
  'emulators:start', '--only', 'auth,firestore,functions,storage', '--project', localProject, '--config', emulatorConfigPath
], { cwd: process.cwd(), env: localEnv, stdio: 'inherit' });
let next;
let shuttingDown = false;

async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  next?.kill('SIGINT');
  emulator.kill('SIGINT');
  await rm(emulatorConfigPath, { force: true });
  process.exitCode = code;
}

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void shutdown(0); });
emulator.once('exit', (code) => {
  if (!shuttingDown) void shutdown(code ?? 1);
});

try {
  run('npm', ['run', 'functions:build']);
  await Promise.all([ports.auth, ports.firestore, ports.functions, ports.storage].map((port) => waitForPort(port)));
  run(process.execPath, ['scripts/provision-local-emulator.mjs']);
  next = spawn('npm', ['run', 'dev:next'], { cwd: process.cwd(), env: localEnv, stdio: 'inherit' });
  next.once('exit', (code) => { void shutdown(code ?? 0); });
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Local development startup failed.');
  await shutdown(1);
}
