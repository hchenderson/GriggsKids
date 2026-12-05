import { initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions/v2";

initializeApp();
setGlobalOptions({
  // Firebase resolves the short form in the explicitly selected project.
  // Provision this restricted identity before deployment; never use default Editor.
  serviceAccount: "griggs-functions@",
  region: "us-central1",
  concurrency: 40,
  minInstances: 0,
  maxInstances: 3,
  memory: "512MiB",
  timeoutSeconds: 60
});
