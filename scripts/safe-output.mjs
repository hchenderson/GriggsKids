const forbiddenKeys = new Set([
  'password', 'passwordHash', 'passwordSalt',
  'accessToken', 'access_token', 'refreshToken', 'refresh_token',
  'idToken', 'id_token', 'token', 'tokens', 'authorization', 'headers',
  'secret', 'secrets', 'privateKey', 'private_key', 'credential', 'credentials',
  'hashConfig', 'hash_config', 'rawResponse', 'rawResponseBody', 'response',
  'userRecord', 'users'
]);

const tracingVariables = [
  'DEBUG', 'FIREBASE_DEBUG', 'NODE_DEBUG', 'GRPC_TRACE', 'GRPC_VERBOSITY',
  'GOOGLE_CLOUD_ENABLE_TRACING'
];

function walkOutput(value, path, seen) {
  if (!value || typeof value !== 'object') return;
  if (seen.has(value)) throw new Error('Unsafe circular output payload.');
  seen.add(value);
  if (Array.isArray(value)) {
    value.forEach((item, index) => walkOutput(item, `${path}[${index}]`, seen));
  } else {
    for (const [key, child] of Object.entries(value)) {
      if (forbiddenKeys.has(key)) throw new Error(`Unsafe output field at ${path}.${key}.`);
      walkOutput(child, `${path}.${key}`, seen);
    }
  }
  seen.delete(value);
}

export function assertSafeOutputPayload(value) {
  walkOutput(value, '$', new Set());
  return value;
}

export function serializeSafeOutput(value) {
  assertSafeOutputPayload(value);
  return JSON.stringify(value, null, 2);
}

export function assertCredentialHandlingEnvironment(env = process.env) {
  const enabledTracing = tracingVariables.filter((name) => env[name]);
  if (enabledTracing.length) throw new Error('Credential handling requires diagnostic tracing to be disabled.');
}
