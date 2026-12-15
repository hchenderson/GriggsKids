import type {
  ActivateEmergencyInput,
  CreateIncidentInput,
  CreateParentAssistanceRequestInput,
  ProposeAttendanceCorrectionInput,
  ReviewAttendanceCorrectionInput,
  ReviewRegistrationInput,
  ReconcileEmergencySubjectInput,
  RecordEmergencyHeadcountInput,
  UpdateIncidentInput,
  UpdateEmergencyInput,
  UpdateParentAssistanceRequestInput,
  TransitionAttendanceInput,
  TransferAttendanceInput,
  SaveServiceDefinitionInput,
  SaveClassroomInput,
  SaveOrganizationSettingsInput,
  UpdateStaffMembershipInput,
  CreateStaffInvitationInput,
  AcceptStaffInvitationInput,
  SaveHouseholdInput,
  SaveChildProfileInput,
  UpdateChildAccessGrantInput,
  CreateTemporaryCaregiverInput,
  RevokeTemporaryCaregiverInput,
  SubmitFamilyChangeRequestInput,
  ReviewFamilyChangeRequestInput,
  RecordClassroomHeadcountInput,
  ReconcileClassroomHeadcountInput,
  GetAuthorizedClassroomsInput,
  SaveVolunteerProfileInput,
  SaveVolunteerScheduleTemplateInput,
  GenerateVolunteerScheduleInput,
  SaveVolunteerAssignmentInput,
  RespondToVolunteerAssignmentInput,
  RequestVolunteerSubstituteInput,
  AcceptVolunteerSubstituteInput,
  RecordVolunteerAttendanceInput
  ,AddCommunityCommentInput,
  CreateCommunityPostInput,
  GetCommunityFeedInput,
  ReactToCommunityPostInput,
  RespondToCommunityPollInput,
  GetCommunityResourcesInput,
  SaveCommunityResourceInput,
  ReviewCommunityResourceInput,
  ReviewCommunityPostInput,
  SaveNotificationPreferencesInput,
  UploadCommunityMediaInput
  ,RegisterNotificationDeviceInput
  ,UnregisterNotificationDeviceInput
  ,GetNotificationContextInput
  ,CreateNotificationDeliveryJobInput
  ,ProcessNotificationDeliveryJobInput
  ,CancelNotificationDeliveryJobInput
  ,GetNotificationDeliveryReportInput
  ,UploadBrandingAssetInput
  ,GetFormsContextInput
  ,SaveFormVersionInput
  ,SubmitFormResponseInput
  ,RevokeFormConsentInput
  ,SaveFamilyVerificationPolicyInput
  ,CompleteFamilyVerificationInput
  ,GetFamilyVerificationContextInput
  ,ExportReportInput
  ,PreviewMigrationInput
  ,ReviewMigrationInput
  ,MigrationExecutionInput
  ,MigrationRollbackInput
  ,GetOperationStatusInput
} from "@griggs-kids/domain";
import { httpsCallable as firebaseCallable, type Functions } from "firebase/functions";

import { getFirebaseServices } from "./client";

function httpsCallable<Input, Output>(functions: Functions, name: string) {
  return firebaseCallable<Input, Output>(functions, name, {
    limitedUseAppCheckTokens: process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS !== "true"
  });
}

export type ParentRegistrationInput = {
  organizationId: string;
  guardian: {
    legalName: string;
    preferredName: string;
    phone: string;
  };
  householdRequest:
    | { kind: "new" }
    | { kind: "existing"; householdReference: string };
  children: Array<{
    legalName: string;
    preferredName: string;
    dateOfBirth: string;
    grade: string | null;
  }>;
  attestations: {
    informationAccurate: true;
    policyAcknowledged: true;
  };
};

export async function submitParentRegistrationCommand(
  input: ParentRegistrationInput
): Promise<{ status: "submitted" }> {
  const { functions } = getFirebaseServices();
  const callable = httpsCallable<ParentRegistrationInput, { status: "submitted" }>(
    functions,
    "submitParentRegistration"
  );
  return (await callable(input)).data;
}

export async function reviewParentRegistrationCommand(
  input: ReviewRegistrationInput
): Promise<{ status: "approved" | "rejected"; alreadyReviewed: boolean; householdId?: string }> {
  const { functions } = getFirebaseServices();
  const callable = httpsCallable<
    ReviewRegistrationInput,
    {
      status: "approved" | "rejected";
      alreadyReviewed: boolean;
      householdId?: string;
    }
  >(functions, "reviewParentRegistration");
  return (await callable(input)).data;
}

export type PickupContext = {
  service: { id: string; name: string; status: string };
  children: Array<{
    id: string;
    preferredName: string;
    classroomId: string | null;
    attendanceState: string | null;
  }>;
  activeCredentials: Array<{
    credentialId: string;
    requiresReplacement: boolean;
    authorizedChildIds: string[];
    shortCode: string;
    expiresAt: string;
    lastVerifiedAt: string | null;
  }>;
};

export type PickupCredentialResult = {
  credential: string;
  shortCode: string;
  expiresAt: string;
  authorizedChildIds: string[];
};

export async function getPickupContextCommand(input: {
  organizationId: string;
  serviceInstanceId: string;
}): Promise<PickupContext> {
  const { functions } = getFirebaseServices();
  return (
    await httpsCallable<typeof input, PickupContext>(functions, "getPickupContext")(input)
  ).data;
}

export async function issuePickupCredentialCommand(input: {
  organizationId: string;
  serviceInstanceId: string;
  childIds: string[];
  idempotencyKey: string;
}): Promise<PickupCredentialResult> {
  const { functions } = getFirebaseServices();
  return (
    await httpsCallable<typeof input, PickupCredentialResult>(
      functions,
      "issuePickupCredential"
    )(input)
  ).data;
}

export async function replacePickupCredentialCommand(input: {
  organizationId: string;
  serviceInstanceId: string;
  credentialId: string;
  idempotencyKey: string;
  reason: string;
}): Promise<PickupCredentialResult> {
  const { functions } = getFirebaseServices();
  return (
    await httpsCallable<typeof input, PickupCredentialResult>(
      functions,
      "replacePickupCredential"
    )(input)
  ).data;
}

export async function verifyPickupCredentialCommand(input: {
  organizationId: string;
  serviceInstanceId: string;
  childId: string;
  credential: string;
  idempotencyKey: string;
}): Promise<{ verificationId: string; childId: string; expiresAt: string }> {
  const { functions } = getFirebaseServices();
  return (
    await httpsCallable<typeof input, { verificationId: string; childId: string; expiresAt: string }>(
      functions,
      "verifyPickupCredential"
    )(input)
  ).data;
}

export async function transitionAttendanceCommand(
  input: TransitionAttendanceInput
): Promise<{ state: string; revision: number }> {
  const { functions } = getFirebaseServices();
  return (
    await httpsCallable<TransitionAttendanceInput, { state: string; revision: number }>(
      functions,
      "transitionAttendance"
    )(input)
  ).data;
}

export async function transferAttendanceCommand(
  input: TransferAttendanceInput
): Promise<{ classroomId: string; revision: number }> {
  const { functions } = getFirebaseServices();
  return (
    await httpsCallable<TransferAttendanceInput, { classroomId: string; revision: number }>(
      functions,
      "transferAttendance"
    )(input)
  ).data;
}

export type ServiceDefinitionCommandResult = {
  serviceDefinitionId: string;
  instanceIds: string[];
  generatedCount: number;
  alreadySaved?: boolean;
};

export async function saveServiceDefinitionCommand(
  input: SaveServiceDefinitionInput
): Promise<ServiceDefinitionCommandResult> {
  const { functions } = getFirebaseServices();
  return (
    await httpsCallable<SaveServiceDefinitionInput, ServiceDefinitionCommandResult>(
      functions,
      "saveServiceDefinition"
    )(input)
  ).data;
}

export type ServiceInstanceStatusCommandResult = {
  serviceInstanceId: string;
  status: "cancelled" | "closed";
  alreadyCompleted: boolean;
};

async function serviceInstanceStatusCommand(
  name: "cancelServiceInstance" | "closeServiceInstance",
  input: { organizationId: string; serviceInstanceId: string; idempotencyKey: string; reason?: string }
): Promise<ServiceInstanceStatusCommandResult> {
  const { functions } = getFirebaseServices();
  return (
    await httpsCallable<typeof input, ServiceInstanceStatusCommandResult>(functions, name)(input)
  ).data;
}

export function cancelServiceInstanceCommand(input: {
  organizationId: string;
  serviceInstanceId: string;
  idempotencyKey: string;
  reason?: string;
}): Promise<ServiceInstanceStatusCommandResult> {
  return serviceInstanceStatusCommand("cancelServiceInstance", input);
}

export function closeServiceInstanceCommand(input: {
  organizationId: string;
  serviceInstanceId: string;
  idempotencyKey: string;
  reason?: string;
}): Promise<ServiceInstanceStatusCommandResult> {
  return serviceInstanceStatusCommand("closeServiceInstance", input);
}

export async function saveClassroomCommand(input: SaveClassroomInput): Promise<{ classroomId: string; alreadySaved: boolean }> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<SaveClassroomInput, { classroomId: string; alreadySaved: boolean }>(functions, "saveClassroom")(input)).data;
}

export async function saveOrganizationSettingsCommand(input: SaveOrganizationSettingsInput): Promise<{ organizationId: string; revision: number; alreadySaved: boolean }> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<SaveOrganizationSettingsInput, { organizationId: string; revision: number; alreadySaved: boolean }>(functions, "saveOrganizationSettings")(input)).data;
}

export async function updateStaffMembershipCommand(input: UpdateStaffMembershipInput): Promise<{ targetUserId: string; permissionVersion: number; status: string; alreadySaved: boolean }> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<UpdateStaffMembershipInput, { targetUserId: string; permissionVersion: number; status: string; alreadySaved: boolean }>(functions, "updateStaffMembership")(input)).data;
}

export async function createStaffInvitationCommand(input: CreateStaffInvitationInput): Promise<{ invitationId: string; invitationToken?: string; expiresAt: string; alreadyCreated: boolean; tokenAvailable?: boolean }> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<CreateStaffInvitationInput, { invitationId: string; invitationToken?: string; expiresAt: string; alreadyCreated: boolean; tokenAvailable?: boolean }>(functions, "createStaffInvitation")(input)).data;
}

export async function cancelStaffInvitationCommand(input: { organizationId: string; invitationId: string; idempotencyKey: string }): Promise<{ invitationId: string; status: string; alreadyCancelled: boolean }> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<typeof input, { invitationId: string; status: string; alreadyCancelled: boolean }>(functions, "cancelStaffInvitation")(input)).data;
}

export async function acceptStaffInvitationCommand(input: AcceptStaffInvitationInput): Promise<{ organizationId: string; status: "active"; alreadyAccepted: boolean }> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<AcceptStaffInvitationInput, { organizationId: string; status: "active"; alreadyAccepted: boolean }>(functions, "acceptStaffInvitation")(input)).data;
}

export type FamilyContext = {
  children: Array<{
    id: string;
    preferredName: string;
    legalName: string;
    dateOfBirth: string | null;
    grade: string | null;
    photoConsent: string;
    access: { relationship: string; recordViewAllowed: boolean; updateInfoAllowed: boolean; checkInAllowed: boolean; pickupAllowed: boolean; sensitiveInfoAllowed: boolean; expiresAt: string | null };
    privateRecords: Record<string, unknown>;
  }>;
  households: Array<{ id: string; displayName: string; primaryContact: Record<string, string> | null; emergencyContacts: Array<Record<string, string>>; communicationPreferences: Record<string, boolean> | null }>;
  changeRequests: Array<{ id: string; kind: string; status: string; reason: string; reviewReason: string | null }>;
};

export async function getFamilyContextCommand(input: { organizationId: string }): Promise<FamilyContext> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<typeof input, FamilyContext>(functions, "getFamilyContext")(input)).data;
}

export async function saveHouseholdCommand(input: SaveHouseholdInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<SaveHouseholdInput, { householdId: string; revision: number; alreadySaved: boolean }>(functions, "saveHousehold")(input)).data;
}

export async function saveChildProfileCommand(input: SaveChildProfileInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<SaveChildProfileInput, { childId: string; revision: number; alreadySaved: boolean }>(functions, "saveChildProfile")(input)).data;
}

export async function updateChildAccessGrantCommand(input: UpdateChildAccessGrantInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<UpdateChildAccessGrantInput, { childId: string; targetUserId: string; permissionVersion: number; alreadySaved: boolean }>(functions, "updateChildAccessGrant")(input)).data;
}

export async function createTemporaryCaregiverCommand(input: CreateTemporaryCaregiverInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<CreateTemporaryCaregiverInput, { authorizationId: string; status: string; alreadyCreated: boolean }>(functions, "createTemporaryCaregiver")(input)).data;
}

export async function revokeTemporaryCaregiverCommand(input: RevokeTemporaryCaregiverInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<RevokeTemporaryCaregiverInput, { authorizationId: string; status: string; alreadyRevoked: boolean }>(functions, "revokeTemporaryCaregiver")(input)).data;
}

export async function submitFamilyChangeRequestCommand(input: SubmitFamilyChangeRequestInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<SubmitFamilyChangeRequestInput, { requestId: string; status: string; alreadySubmitted: boolean }>(functions, "submitFamilyChangeRequest")(input)).data;
}

export async function reviewFamilyChangeRequestCommand(input: ReviewFamilyChangeRequestInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<ReviewFamilyChangeRequestInput, { requestId: string; status: string; alreadyReviewed: boolean }>(functions, "reviewFamilyChangeRequest")(input)).data;
}

export type OperationalSnapshot = {
  service: { id: string; name: string; status: string };
  counts: { expected: number; preCheckedIn: number; present: number; pickupRequested: number; checkedOut: number; unresolvedCorrections: number; assistanceRequests: number; unresolvedHeadcounts: number };
  rooms: Array<{ id: string; name: string; capacity: number; preCheckedIn: number; present: number; expectedChildIds: string[]; revision: number; headcountStatus: string; discrepancy: boolean }>;
  updatedAt: string;
};

export type ClassroomRosterProjection = {
  serviceInstanceId: string;
  classroomId: string;
  updatedAt: string;
  rows: Array<{ childId: string; preferredName: string; classroomId: string; state: string; revision: number }>;
};

export async function getClassroomRosterCommand(input: { organizationId: string; serviceInstanceId: string; classroomId: string }): Promise<ClassroomRosterProjection> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<typeof input, ClassroomRosterProjection>(functions, "getClassroomRoster")(input)).data;
}

export async function getOperationalSnapshotCommand(input: { organizationId: string; serviceInstanceId: string }): Promise<OperationalSnapshot> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<typeof input, OperationalSnapshot>(functions, "getOperationalSnapshot")(input)).data;
}

export async function recordClassroomHeadcountCommand(input: RecordClassroomHeadcountInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<RecordClassroomHeadcountInput, { revision: number; status: string; discrepancy: boolean }>(functions, "recordClassroomHeadcount")(input)).data;
}

export async function reconcileClassroomHeadcountCommand(input: ReconcileClassroomHeadcountInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<ReconcileClassroomHeadcountInput, { revision: number; status: string }>(functions, "reconcileClassroomHeadcount")(input)).data;
}

export type AuthorizedClassroom = {
  id: string;
  name: string;
  maximumCapacity: number | null;
  minimumAgeMonths: number | null;
  maximumAgeMonths: number | null;
  eligibleGrades: string[];
};

export async function getAuthorizedClassroomsCommand(input: GetAuthorizedClassroomsInput): Promise<{ classrooms: AuthorizedClassroom[] }> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<GetAuthorizedClassroomsInput, { classrooms: AuthorizedClassroom[] }>(functions, "getAuthorizedClassrooms")(input)).data;
}

export type VolunteerOperations = {
  volunteers: Array<{ id: string; displayName: string; email: string; phone: string; status: string; clearanceStatus: string; clearanceExpiresAt: string | null; qualifications: unknown[]; training: unknown[]; recurringAvailability: unknown[]; unavailableDates: string[]; assignedClassroomIds: string[]; revision: number }>;
  assignments: Array<Record<string, unknown> & { id: string; serviceStartsAt: string | null; serviceEndsAt: string | null }>;
  templates: Array<Record<string, unknown> & { id: string }>;
  notifications: Array<Record<string, unknown> & { id: string }>;
  services: Array<{ id: string; name: string; status: string; startsAt: string; timeZone: string; classroomIds: string[] }>;
  classrooms: Array<{ id: string; name: string; minimumStaffing: number; assignedTeacherIds: string[] }>;
  staffing: Array<{ serviceInstanceId: string; classroomId: string; required: number; assigned: number; ready: boolean }>;
  substituteRequests: Array<Record<string, unknown> & { id: string }>;
  viewer: { userId: string; administrator: boolean };
};

export async function getVolunteerOperationsCommand(input: { organizationId: string; fromDate?: string; toDate?: string }): Promise<VolunteerOperations> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<typeof input, VolunteerOperations>(functions, "getVolunteerOperations")(input)).data;
}

export async function saveVolunteerProfileCommand(input: SaveVolunteerProfileInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<SaveVolunteerProfileInput, { userId: string; revision: number; alreadySaved: boolean }>(functions, "saveVolunteerProfile")(input)).data;
}

export async function saveVolunteerScheduleTemplateCommand(input: SaveVolunteerScheduleTemplateInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<SaveVolunteerScheduleTemplateInput, { templateId: string; revision: number; alreadySaved: boolean }>(functions, "saveVolunteerScheduleTemplate")(input)).data;
}

export type VolunteerScheduleGenerationResult = {
  generated: number;
  existing: number;
  skipped: Array<{ templateId: string; serviceInstanceId: string; reason: string }>;
};

export async function generateVolunteerScheduleCommand(input: GenerateVolunteerScheduleInput): Promise<VolunteerScheduleGenerationResult> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<GenerateVolunteerScheduleInput, VolunteerScheduleGenerationResult>(functions, "generateVolunteerSchedule")(input)).data;
}

export async function saveVolunteerAssignmentCommand(input: SaveVolunteerAssignmentInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<SaveVolunteerAssignmentInput, { assignmentId: string; revision: number; status: string; eligibilityWarning: string | null; alreadySaved: boolean }>(functions, "saveVolunteerAssignment")(input)).data;
}

export async function respondToVolunteerAssignmentCommand(input: RespondToVolunteerAssignmentInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<RespondToVolunteerAssignmentInput, { assignmentId: string; status: string; revision: number; alreadyResponded: boolean }>(functions, "respondToVolunteerAssignment")(input)).data;
}

export async function requestVolunteerSubstituteCommand(input: RequestVolunteerSubstituteInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<RequestVolunteerSubstituteInput, { requestId: string; status: string; alreadyRequested: boolean }>(functions, "requestVolunteerSubstitute")(input)).data;
}

export async function acceptVolunteerSubstituteCommand(input: AcceptVolunteerSubstituteInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<AcceptVolunteerSubstituteInput, { requestId: string; assignmentId: string; volunteerId: string; status: string; revision: number; alreadyAccepted: boolean }>(functions, "acceptVolunteerSubstitute")(input)).data;
}

export async function recordVolunteerAttendanceCommand(input: RecordVolunteerAttendanceInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<RecordVolunteerAttendanceInput, { assignmentId: string; attendanceStatus: string; revision: number; alreadyRecorded: boolean }>(functions, "recordVolunteerAttendance")(input)).data;
}

export type AttendanceCorrectionResult = {
  correctionId: string;
  status: "pending" | "approved" | "rejected";
  alreadySubmitted?: boolean;
  alreadyReviewed?: boolean;
  revision?: number | null;
};

export async function proposeAttendanceCorrectionCommand(
  input: ProposeAttendanceCorrectionInput
): Promise<AttendanceCorrectionResult> {
  const { functions } = getFirebaseServices();
  const callable = httpsCallable<
    ProposeAttendanceCorrectionInput,
    AttendanceCorrectionResult
  >(functions, "proposeAttendanceCorrection");
  return (await callable(input)).data;
}

export type CommunityFeed = {
  posts: Array<{
    post: import("@griggs-kids/domain").CommunityPost;
    comments: Array<{ id: string; authorName: string; body: string; createdAt: string | null }>;
    reactionCount: number;
    reacted: boolean;
    poll: (import("@griggs-kids/domain").CommunityPoll & { viewerHasVoted: boolean; results: Array<{ optionId: string; count: number }> }) | null;
  }>;
  preferences: import("@griggs-kids/domain").NotificationPreferences;
  viewer: { userId: string; administrator: boolean; authorizedChildren: Array<{ id: string; preferredName: string }> };
};

export async function getCommunityFeedCommand(input: GetCommunityFeedInput): Promise<CommunityFeed> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<GetCommunityFeedInput, CommunityFeed>(functions, "getCommunityFeed")(input)).data;
}

export async function createCommunityPostCommand(input: CreateCommunityPostInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<CreateCommunityPostInput, { postId: string; status: string; revision: number; alreadyCreated: boolean }>(functions, "createCommunityPost")(input)).data;
}

export async function reviewCommunityPostCommand(input: ReviewCommunityPostInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<ReviewCommunityPostInput, { postId: string; status: string; revision: number; alreadyReviewed: boolean }>(functions, "reviewCommunityPost")(input)).data;
}

export async function addCommunityCommentCommand(input: AddCommunityCommentInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<AddCommunityCommentInput, { commentId: string; alreadyAdded: boolean }>(functions, "addCommunityComment")(input)).data;
}

export async function reactToCommunityPostCommand(input: ReactToCommunityPostInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<ReactToCommunityPostInput, { active: boolean; reaction: string; alreadyApplied: boolean }>(functions, "reactToCommunityPost")(input)).data;
}

export async function respondToCommunityPollCommand(input: RespondToCommunityPollInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<RespondToCommunityPollInput, { postId: string; optionIds: string[]; alreadyResponded: boolean }>(functions, "respondToCommunityPoll")(input)).data;
}

export async function getCommunityResourcesCommand(input: GetCommunityResourcesInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<GetCommunityResourcesInput, { resources: import("@griggs-kids/domain").CommunityResource[] }>(functions, "getCommunityResources")(input)).data;
}

export async function saveCommunityResourceCommand(input: SaveCommunityResourceInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<SaveCommunityResourceInput, { resourceId: string; status: string; revision: number; alreadySaved: boolean }>(functions, "saveCommunityResource")(input)).data;
}

export async function reviewCommunityResourceCommand(input: ReviewCommunityResourceInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<ReviewCommunityResourceInput, { resourceId: string; status: string; revision: number; alreadyReviewed: boolean }>(functions, "reviewCommunityResource")(input)).data;
}

export async function saveNotificationPreferencesCommand(input: SaveNotificationPreferencesInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<SaveNotificationPreferencesInput, { revision: number; alreadySaved: boolean }>(functions, "saveNotificationPreferences")(input)).data;
}

export async function uploadCommunityMediaCommand(input: UploadCommunityMediaInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<UploadCommunityMediaInput, { mediaId: string; postId: string; status: string; storagePath?: string; thumbnailPath?: string; alreadyProcessed: boolean }>(functions, "uploadCommunityMedia")(input)).data;
}

export async function registerNotificationDeviceCommand(input: RegisterNotificationDeviceInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<RegisterNotificationDeviceInput, { installationId: string; status: string; alreadyRegistered: boolean }>(functions, "registerNotificationDevice")(input)).data;
}

export async function unregisterNotificationDeviceCommand(input: UnregisterNotificationDeviceInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<UnregisterNotificationDeviceInput, { installationId: string; status: string; alreadyUnregistered: boolean }>(functions, "unregisterNotificationDevice")(input)).data;
}

export async function getNotificationContextCommand(input: GetNotificationContextInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<GetNotificationContextInput, { preferences: import("@griggs-kids/domain").NotificationPreferences; devices: Array<{ installationId: string; platform: string; permission: string; status: string; updatedAt: string | null }> }>(functions, "getNotificationContext")(input)).data;
}

export async function createNotificationDeliveryJobCommand(input: CreateNotificationDeliveryJobInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<CreateNotificationDeliveryJobInput, { jobId: string; status: string; recipientCount: number; channelCount: number }>(functions, "createNotificationDeliveryJob")(input)).data;
}

export async function processNotificationDeliveryJobCommand(input: ProcessNotificationDeliveryJobInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<ProcessNotificationDeliveryJobInput, { jobId: string; status: string; delivered: number; skipped: number; uncertain: number; provider: string }>(functions, "processNotificationDeliveryJob")(input)).data;
}

export async function cancelNotificationDeliveryJobCommand(input: CancelNotificationDeliveryJobInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<CancelNotificationDeliveryJobInput, { jobId: string; status: string; reason: string }>(functions, "cancelNotificationDeliveryJob")(input)).data;
}

export async function getNotificationDeliveryReportCommand(input: GetNotificationDeliveryReportInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<GetNotificationDeliveryReportInput, { jobs: Array<{ id: string; category: string; status: string; channels: string[]; recipientCount: number; attempts: number; lastResult: Record<string, unknown> | null; createdAt: string | null; lastProcessedAt: string | null }> }>(functions, "getNotificationDeliveryReport")(input)).data;
}

export async function uploadBrandingAssetCommand(input: UploadBrandingAssetInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<UploadBrandingAssetInput, { organizationId: string; variant: string; storagePath: string; status: string; metadataRemoved: boolean }>(functions, "uploadBrandingAsset")(input)).data;
}

export type FormsContext = {
  forms: import("@griggs-kids/domain").FormVersion[];
  responses: Array<{ id: string; formId: string; versionId: string; formTitle: string; householdId: string | null; childId: string | null; targetLabel: string; respondentUserId?: string; answers?: Record<string, string | boolean | null>; submittedAt: string | null; consentStatus: "active" | "revoked" | "expired"; consentExpiresAt: string | null; revokedAt: string | null; status: "submitted" }>;
  targets: { households: Array<{ id: string; displayName: string }>; children: Array<{ id: string; preferredName: string }> };
  viewer: { administrator: boolean; userId: string };
};

export async function getFormsContextCommand(input: GetFormsContextInput): Promise<FormsContext> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<GetFormsContextInput, FormsContext>(functions, "getFormsContext")(input)).data;
}

export async function saveFormVersionCommand(input: SaveFormVersionInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<SaveFormVersionInput, { formId: string; versionId: string; status: string; revision: number; alreadySaved: boolean }>(functions, "saveFormVersion")(input)).data;
}

export async function submitFormResponseCommand(input: SubmitFormResponseInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<SubmitFormResponseInput, { responseId: string; status: string; alreadySubmitted: boolean }>(functions, "submitFormResponse")(input)).data;
}

export async function revokeFormConsentCommand(input: RevokeFormConsentInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<RevokeFormConsentInput, { responseId: string; status: string; alreadyRevoked: boolean }>(functions, "revokeFormConsent")(input)).data;
}

export type FamilyVerificationContext = {
  policy: { enabled: boolean; verificationIntervalDays: number; reminderLeadDays: number; revision: number };
  targets: Array<{ id: string; kind: "household" | "child"; label: string; dueAt: string | null; lastVerifiedAt: string | null; status: "due" | "current" | "disabled" }>;
  recent: Array<{ id: string; reviewerUserId: string; householdId: string; childIds: string[]; reviewedSections: string[]; verifiedAt: string | null }>;
  viewer: { administrator: boolean; userId: string };
};

export async function getFamilyVerificationContextCommand(input: GetFamilyVerificationContextInput): Promise<FamilyVerificationContext> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<GetFamilyVerificationContextInput, FamilyVerificationContext>(functions, "getFamilyVerificationContext")(input)).data;
}

export async function saveFamilyVerificationPolicyCommand(input: SaveFamilyVerificationPolicyInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<SaveFamilyVerificationPolicyInput, { revision: number; verificationIntervalDays: number; reminderLeadDays: number; enabled: boolean; alreadySaved: boolean }>(functions, "saveFamilyVerificationPolicy")(input)).data;
}

export async function completeFamilyVerificationCommand(input: CompleteFamilyVerificationInput) {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<CompleteFamilyVerificationInput, { verificationId: string; status: string; dueAt: string; requestIds: string[]; alreadyCompleted: boolean }>(functions, "completeFamilyVerification")(input)).data;
}

export type ReportingContext = {
  period: { fromDate: string; toDate: string; timeZone: string };
  branding: { displayName: string; shortName: string; primaryColor: string; accentColor: string };
  attendance: {
    serviceCount: number;
    preCheckedIn: number;
    physicalAttendance: number;
    pickupRequests: number;
    completedReleases: number;
    unresolvedCorrections: number;
    unresolvedHeadcounts: number;
    services: Array<{ id: string; name: string; date: string | null; status: string; preCheckedIn: number; physicallyPresent: number; pickupRequested: number; checkedOut: number; unresolvedCorrections: number; unresolvedHeadcounts: number }>;
    classrooms: Array<{ classroomId: string; name: string; physicalAttendance: number; pickupRequests: number; checkedOut: number }>;
  };
  volunteers: { assignments: number; accepted: number; attended: number; noShows: number; fulfillmentRate: number | null };
  engagement: { publishedForms: number; formResponses: number; approvedPosts: number; visibleComments: number; reactions: number; consentExpiring: number; familyVerificationsCompleted: number; familyVerificationsDue: number };
  families: { activeChildren: number; newlyRegisteredHouseholds: number; firstTimeFamilies: number; returningFamilies: number; upcomingBirthdays: number; promotionReview: number };
  historical: { serviceCount: number; recordedAbsences: number; childrenAtAbsenceThreshold: number; absenceThresholdServices: number; classroomAssignments: number; sourceScope: "bounded_service_history" };
  outreach: { followUpRequired: number; followUpResolved: number; parentNotificationsCompleted: number; parentNotificationsPending: number; sourceScope: "incident_follow_up_records" };
  aggregation: { status: "fresh" | "stale" | "not_scheduled"; generatedAt: string | null; source: "scheduled_snapshot" | "on_demand" };
  communications: { deliveryAttempts: number; simulatedDelivered: number; skipped: number; failedOrUncertain: number };
  generatedAt: string;
};

export async function getReportingContextCommand(input: { organizationId: string; fromDate: string; toDate: string }): Promise<ReportingContext> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<typeof input, ReportingContext>(functions, "getReportingContext")(input)).data;
}

export type ReportExportResult = { fileName: string; contentType: string; content: string; alreadyExported: boolean };

export async function exportReportCommand(input: ExportReportInput): Promise<ReportExportResult> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<ExportReportInput, ReportExportResult>(functions, "exportReport")(input)).data;
}

export type MigrationPreviewResult = {
  migrationId: string;
  status: "previewed" | "needs_review" | "approved_for_rehearsal" | "rejected" | "rehearsal_in_progress" | "rehearsal_completed" | "rehearsal_rolled_back";
  revision: number;
  counts: { total: number; households: number; guardians: number; children: number };
  errors: string[];
  warnings: string[];
};

export async function previewMigrationCommand(input: PreviewMigrationInput): Promise<MigrationPreviewResult> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<PreviewMigrationInput, MigrationPreviewResult>(functions, "previewMigration")(input)).data;
}

export async function reviewMigrationCommand(input: ReviewMigrationInput): Promise<{ migrationId: string; status: "approved_for_rehearsal" | "rejected"; revision: number }> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<ReviewMigrationInput, { migrationId: string; status: "approved_for_rehearsal" | "rejected"; revision: number }>(functions, "reviewMigration")(input)).data;
}

export type MigrationExecutionResult = {
  migrationId: string;
  runId: string;
  status: "rehearsal_in_progress" | "rehearsal_completed";
  revision: number;
  processed: number;
  completed: number;
  remaining: number;
};

export async function executeMigrationRehearsalCommand(input: MigrationExecutionInput): Promise<MigrationExecutionResult> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<MigrationExecutionInput, MigrationExecutionResult>(functions, "executeMigrationRehearsal")(input)).data;
}

export async function rollbackMigrationRehearsalCommand(input: MigrationRollbackInput): Promise<{ migrationId: string; status: "rehearsal_rolled_back"; revision: number; compensatedRecords: number }> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<MigrationRollbackInput, { migrationId: string; status: "rehearsal_rolled_back"; revision: number; compensatedRecords: number }>(functions, "rollbackMigrationRehearsal")(input)).data;
}

export type OperationStatusResult = {
  status: "committed" | "not_found";
  command: string;
  idempotencyKey: string;
  result?: Record<string, unknown> | null;
  committedAt?: unknown;
};

export async function getOperationStatusCommand(input: GetOperationStatusInput): Promise<OperationStatusResult> {
  const { functions } = getFirebaseServices();
  return (await httpsCallable<GetOperationStatusInput, OperationStatusResult>(functions, "getOperationStatus")(input)).data;
}

export async function reviewAttendanceCorrectionCommand(
  input: ReviewAttendanceCorrectionInput
): Promise<AttendanceCorrectionResult> {
  const { functions } = getFirebaseServices();
  const callable = httpsCallable<ReviewAttendanceCorrectionInput, AttendanceCorrectionResult>(
    functions,
    "reviewAttendanceCorrection"
  );
  return (await callable(input)).data;
}

export type ParentAssistanceCommandResult = {
  requestId: string;
  status: "open" | "acknowledged" | "escalated" | "resolved";
  revision: number;
  recipientCount?: number;
  notificationStatus?: "in_app_created" | "no_authorized_recipient";
  alreadySubmitted?: boolean;
  alreadyCompleted?: boolean;
};

export async function createParentAssistanceRequestCommand(
  input: CreateParentAssistanceRequestInput
): Promise<ParentAssistanceCommandResult> {
  const { functions } = getFirebaseServices();
  const callable = httpsCallable<
    CreateParentAssistanceRequestInput,
    ParentAssistanceCommandResult
  >(functions, "createParentAssistanceRequest");
  return (await callable(input)).data;
}

export async function updateParentAssistanceRequestCommand(
  input: UpdateParentAssistanceRequestInput
): Promise<ParentAssistanceCommandResult> {
  const { functions } = getFirebaseServices();
  const callable = httpsCallable<
    UpdateParentAssistanceRequestInput,
    ParentAssistanceCommandResult
  >(functions, "updateParentAssistanceRequest");
  return (await callable(input)).data;
}

export type IncidentCommandResult = {
  incidentId: string;
  status: "submitted" | "under_review" | "follow_up" | "resolved";
  revision: number;
  parentNotificationStatus:
    | "pending_decision"
    | "pending"
    | "notified"
    | "not_required"
    | "no_authorized_recipient";
  alreadySubmitted?: boolean;
  alreadyCompleted?: boolean;
};

export async function createIncidentCommand(
  input: CreateIncidentInput
): Promise<IncidentCommandResult> {
  const { functions } = getFirebaseServices();
  const callable = httpsCallable<CreateIncidentInput, IncidentCommandResult>(
    functions,
    "createIncident"
  );
  return (await callable(input)).data;
}

export async function updateIncidentCommand(
  input: UpdateIncidentInput
): Promise<IncidentCommandResult> {
  const { functions } = getFirebaseServices();
  const callable = httpsCallable<UpdateIncidentInput, IncidentCommandResult>(
    functions,
    "updateIncident"
  );
  return (await callable(input)).data;
}

export type EmergencyCommandResult = {
  emergencyId: string;
  status?: string;
  revision: number;
  childCount?: number;
  staffCount?: number;
  alreadyActivated?: boolean;
  alreadyCompleted?: boolean;
};

export async function activateEmergencyCommand(
  input: ActivateEmergencyInput
): Promise<EmergencyCommandResult> {
  const { functions } = getFirebaseServices();
  return (
    await httpsCallable<ActivateEmergencyInput, EmergencyCommandResult>(
      functions,
      "activateEmergency"
    )(input)
  ).data;
}

export async function reconcileEmergencySubjectCommand(
  input: ReconcileEmergencySubjectInput
): Promise<EmergencyCommandResult> {
  const { functions } = getFirebaseServices();
  return (
    await httpsCallable<ReconcileEmergencySubjectInput, EmergencyCommandResult>(
      functions,
      "reconcileEmergencySubject"
    )(input)
  ).data;
}

export async function recordEmergencyHeadcountCommand(
  input: RecordEmergencyHeadcountInput
): Promise<EmergencyCommandResult> {
  const { functions } = getFirebaseServices();
  return (
    await httpsCallable<RecordEmergencyHeadcountInput, EmergencyCommandResult>(
      functions,
      "recordEmergencyHeadcount"
    )(input)
  ).data;
}

export async function updateEmergencyCommand(
  input: UpdateEmergencyInput
): Promise<EmergencyCommandResult> {
  const { functions } = getFirebaseServices();
  return (
    await httpsCallable<UpdateEmergencyInput, EmergencyCommandResult>(functions, "updateEmergency")(
      input
    )
  ).data;
}
