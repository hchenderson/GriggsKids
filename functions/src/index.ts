// Evaluate runtime policy before re-exported modules construct their endpoints.
// ESM evaluates dependencies before this module's body, so options belong here.
import "./core/runtime.js";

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
  cancelServiceInstance,
  closeServiceInstance,
  saveServiceDefinition
} from "./callable/service-administration.js";
export {
  getOperationalSnapshot,
  recordClassroomHeadcount,
  reconcileClassroomHeadcount
} from "./callable/attendance-operations.js";
export { getClassroomRoster } from "./callable/classroom-roster.js";
export { getAuthorizedClassrooms } from "./callable/classroom-directory.js";
export { saveClassroom } from "./callable/classroom-administration.js";
export {
  getFamilyContext,
  saveHousehold,
  saveChildProfile,
  updateChildAccessGrant,
  createTemporaryCaregiver,
  revokeTemporaryCaregiver,
  submitFamilyChangeRequest,
  reviewFamilyChangeRequest
} from "./callable/family-administration.js";
export {
  getFamilyVerificationContext,
  saveFamilyVerificationPolicy,
  completeFamilyVerification
} from "./callable/family-verification.js";
export {
  acceptStaffInvitation,
  cancelStaffInvitation,
  createStaffInvitation,
  saveOrganizationSettings,
  updateStaffMembership
} from "./callable/organization-administration.js";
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
export {
  getVolunteerOperations,
  saveVolunteerProfile,
  saveVolunteerScheduleTemplate,
  generateVolunteerSchedule,
  saveVolunteerAssignment,
  respondToVolunteerAssignment,
  requestVolunteerSubstitute,
  acceptVolunteerSubstitute,
  recordVolunteerAttendance
} from "./callable/volunteer-management.js";
export {
  getCommunityFeed,
  createCommunityPost,
  reviewCommunityPost,
  addCommunityComment,
  reactToCommunityPost,
  respondToCommunityPoll,
  getCommunityResources,
  saveCommunityResource,
  reviewCommunityResource,
  saveNotificationPreferences,
  uploadCommunityMedia
} from "./callable/community-communications.js";
export {
  getFormsContext,
  saveFormVersion,
  submitFormResponse,
  revokeFormConsent
} from "./callable/forms-consent.js";
export { getReportingContext, exportReport } from "./callable/reporting.js";
export { previewMigration, reviewMigration, executeMigrationRehearsal, rollbackMigrationRehearsal } from "./callable/migration.js";
export { getOperationStatus } from "./callable/operation-status.js";
export { getNotificationContext, registerNotificationDevice, unregisterNotificationDevice } from "./callable/notification-delivery.js";
export { cancelNotificationDeliveryJob, createNotificationDeliveryJob, getNotificationDeliveryReport, processNotificationDeliveryJob } from "./callable/notification-jobs.js";
export { uploadBrandingAsset } from "./callable/branding-assets.js";
