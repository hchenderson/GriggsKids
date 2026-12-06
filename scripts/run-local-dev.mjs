import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';

import { localProject } from './provision-local-emulator.mjs';

const localEnv = {
  ...process.env,
  GCLOUD_PROJECT: localProject,
  GOOGLE_CLOUD_PROJECT: localProject,
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199',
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

const emulator = spawn('firebase', ['emulators:start', '--only', 'auth,firestore,functions,storage', '--project', localProject], {
  cwd: process.cwd(),
  env: localEnv,
  stdio: 'inherit'
});
let next;
let shuttingDown = false;

async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  next?.kill('SIGINT');
  emulator.kill('SIGINT');
  process.exitCode = code;
}

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void shutdown(0); });
emulator.once('exit', (code) => {
  if (!shuttingDown) void shutdown(code ?? 1);
});

try {
  run('npm', ['run', 'functions:build']);
  await Promise.all([9099, 8080, 5001, 9199].map((port) => waitForPort(port)));
  run(process.execPath, ['scripts/provision-local-emulator.mjs']);
  next = spawn('npm', ['run', 'dev:next'], { cwd: process.cwd(), env: localEnv, stdio: 'inherit' });
  next.once('exit', (code) => { void shutdown(code ?? 0); });
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Local development startup failed.');
  await shutdown(1);
}
