import { execFileSync } from 'node:child_process';
import { Firestore } from 'firebase-admin/firestore';
import { OAuth2Client } from 'google-auth-library';
import { validateStagingTarget } from './staging-fixtures.mjs';

function readOperatorToken() {
  return execFileSync('gcloud', ['auth', 'print-access-token'], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']
  }).trim();
}

export function createStagingOperator(project, readToken = readOperatorToken) {
  validateStagingTarget(project);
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
  return { db, credential, authClient };
}
