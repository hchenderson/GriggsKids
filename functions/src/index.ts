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
export { reviewParentRegistration } from "./callable/review-registration.js";
export {
  getPickupContext,
  issuePickupCredential,
  replacePickupCredential,
  verifyPickupCredential
} from "./callable/pickup-credentials.js";
export { transitionAttendance } from "./callable/transition-attendance.js";
export { transferAttendance } from "./callable/transfer-attendance.js";
export {
  proposeAttendanceCorrection,
  reviewAttendanceCorrection
} from "./callable/attendance-corrections.js";
export {
  createParentAssistanceRequest,
  updateParentAssistanceRequest
} from "./callable/parent-assistance.js";
export { createIncident, updateIncident } from "./callable/incidents.js";
export {
  activateEmergency,
  reconcileEmergencySubject,
  recordEmergencyHeadcount,
  updateEmergency
} from "./callable/emergency-operations.js";
export { expirePickupCredentials } from "./scheduled/maintenance.js";
