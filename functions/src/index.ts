import { initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions/v2";

initializeApp();
setGlobalOptions({
  region: "us-central1",
  concurrency: 40,
  maxInstances: 20,
  memory: "512MiB"
});

export { submitParentRegistration } from "./callable/parent-registration.js";
export { issuePickupCredential, verifyPickupCredential } from "./callable/pickup-credentials.js";
export { transitionAttendance } from "./callable/transition-attendance.js";
export { expirePickupCredentials } from "./scheduled/maintenance.js";
