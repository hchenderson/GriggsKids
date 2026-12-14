import { execFileSync } from 'node:child_process';
import { Firestore } from 'firebase-admin/firestore';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { OAuth2Client } from 'google-auth-library';
import { validateStagingTarget } from './staging-fixtures.mjs';

export const stagingRotationServiceAccount = 'griggs-staging-rotation@griggskids-abe36.iam.gserviceaccount.com';
const configurationPattern = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,62}$/;

function validateImpersonationTarget(serviceAccount) {
  if (serviceAccount !== stagingRotationServiceAccount) {
    const error = new Error('Staging rotation requires the approved Griggs Kids impersonation target.');
    error.code = 'ROTATION_SERVICE_ACCOUNT_INVALID';
    throw error;
  }
  return serviceAccount;
}

export function buildOperatorTokenArgs(project, serviceAccount, configuration) {
  if (!configuration || !configurationPattern.test(configuration)) {
    const error = new Error('The isolated gcloud configuration name is invalid.');
    error.code = configuration ? 'ROTATION_CONFIGURATION_INVALID' : 'ROTATION_CONFIGURATION_MISSING';
    throw error;
  }
  return [
    '--configuration', configuration,
    'auth', 'print-access-token',
    '--impersonate-service-account', serviceAccount,
    '--project', project,
    '--billing-project', project,
    '--quiet'
  ];
}

function readOperatorToken(project, serviceAccount, configuration = process.env.GRIGGS_GCLOUD_CONFIGURATION) {
  if (!configuration) {
    const error = new Error('An isolated gcloud configuration is required.');
    error.code = 'ROTATION_CONFIGURATION_MISSING';
    throw error;
  }
  const args = buildOperatorTokenArgs(project, serviceAccount, configuration);
  try {
    const token = execFileSync('gcloud', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    if (!token || /\s/.test(token)) {
      const error = new Error('The impersonated token response was empty or malformed.');
      error.code = 'ROTATION_TOKEN_INVALID';
      throw error;
    }
    return token;
  } catch (error) {
    if (typeof error?.code === 'string' && error.code.startsWith('ROTATION_')) throw error;
    const safeError = new Error('The isolated impersonation command failed.');
    safeError.code = 'ROTATION_IMPERSONATION_FAILED';
    throw safeError;
  }
}

export function createStagingOperator(project, options = {}) {
  validateStagingTarget(project);
  const normalized = typeof options === 'function' ? { readToken: options } : options;
  const serviceAccount = validateImpersonationTarget(normalized.serviceAccount ?? process.env.GRIGGS_STAGING_IMPERSONATE_SERVICE_ACCOUNT);
  const readToken = normalized.readToken ?? (() => readOperatorToken(project, serviceAccount));
  const authClient = new OAuth2Client({ quotaProjectId: project, eagerRefreshThresholdMillis: 30_000 });
  authClient.refreshHandler = async () => {
    const access_token = await readToken();
    if (!access_token || /\s/.test(access_token)) throw new Error('Operator authentication is unavailable.');
    return { access_token, expiry_date: Date.now() + 300_000 };
  };
  // Admin Auth accepts a Credential, but Admin getFirestore rejects custom
  // Credential implementations. Use its exported Google Cloud Firestore client
  // with the supported OAuth authClient option, not ambient ADC or a key file.
  const db = new Firestore({ projectId: project, databaseId: '(default)', authClient });
  const credential = { async getAccessToken() {
    const { token } = await authClient.getAccessToken();
    if (!token) throw new Error('Operator authentication is unavailable.');
    return { access_token: token, expires_in: 300 };
  } };
  return { db, credential, authClient, serviceAccount };
}

export async function preflightStagingOperator(project, options = {}) {
  const { db, credential, authClient, serviceAccount } = createStagingOperator(project, options);
  let app;
  try {
    try {
      app = initializeApp({ projectId: project, credential }, 'synthetic-staging-rotation-preflight');
    } catch {
      const error = new Error('Firebase Admin initialization failed for the explicit staging project.');
      error.code = 'ROTATION_ADMIN_INITIALIZATION_FAILED';
      throw error;
    }
    try {
      await credential.getAccessToken();
    } catch (cause) {
      const error = new Error('Impersonated credential acquisition failed.');
      error.code = cause?.code?.startsWith?.('ROTATION_') ? cause.code : 'ROTATION_TOKEN_ACQUISITION_FAILED';
      throw error;
    }
    // This is one known synthetic identity, used only to prove the Auth Admin
    // permission. No user fields are returned, logged, or serialized.
    try {
      await getAuth(app).getUser('synthetic-staging-administrator');
    } catch {
      const error = new Error('Firebase Authentication user lookup was rejected.');
      error.code = 'ROTATION_AUTH_LOOKUP_FAILED';
      throw error;
    }
    return {
      project,
      quotaProject: authClient.quotaProjectId,
      serviceAccount,
      credentialsSource: 'gcloud-service-account-impersonation',
      tokenAcquired: true,
      authAdminReadable: true,
      secretsPrinted: false
    };
  } finally {
    if (app) await deleteApp(app);
    await db.terminate();
  }
}
