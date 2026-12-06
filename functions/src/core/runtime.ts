import { initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions/v2";

// GCLOUD_PROJECT is supplied by Firebase CLI discovery and the cloud runtime.
// Full addresses are required by the CLI's Secret Manager IAM path.
const projectId = process.env.GCLOUD_PROJECT;
if (!projectId || !/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(projectId)) {
  throw new Error("An explicit valid Firebase runtime project is required.");
}
export const pickupRuntimeServiceAccount = `griggs-pickup@${projectId}.iam.gserviceaccount.com`;

initializeApp();
setGlobalOptions({
  // Provision these restricted identities before deployment; never use default Editor.
  serviceAccount: `griggs-functions@${projectId}.iam.gserviceaccount.com`,
  region: "us-central1",
  concurrency: 40,
  minInstances: 0,
  maxInstances: 3,
  memory: "512MiB",
  timeoutSeconds: 60
});
