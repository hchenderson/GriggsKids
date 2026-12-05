import { initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions/v2";

initializeApp();
setGlobalOptions({
  region: "us-central1",
  concurrency: 40,
  minInstances: 0,
  maxInstances: 3,
  memory: "512MiB",
  timeoutSeconds: 60
});
