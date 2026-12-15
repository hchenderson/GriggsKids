import {
  GetOperationStatusInputSchema,
  type OperationStatusCommand
} from "@griggs-kids/domain";
import { getFirestore, type DocumentData, type DocumentSnapshot } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireVerifiedRequest } from "../core/authz.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

type OperationLocation = { kind: "organization" | "service" | "emergency"; collection: string };

const locations: Record<OperationStatusCommand, OperationLocation> = {
  transition_attendance: { kind: "service", collection: "attendanceOperations" },
  transfer_attendance: { kind: "service", collection: "roomTransferOperations" },
  issue_pickup_credential: { kind: "service", collection: "pickupCredentialOperations" },
  verify_pickup_credential: { kind: "service", collection: "pickupCredentialOperations" },
  replace_pickup_credential: { kind: "service", collection: "pickupCredentialOperations" },
  record_classroom_headcount: { kind: "service", collection: "attendanceOperations" },
  reconcile_classroom_headcount: { kind: "service", collection: "attendanceOperations" },
  review_attendance_correction: { kind: "service", collection: "attendanceCorrectionOperations" },
  propose_attendance_correction: { kind: "service", collection: "attendanceCorrectionOperations" },
  save_service_definition: { kind: "organization", collection: "serviceDefinitionOperations" },
  service_instance_cancel: { kind: "organization", collection: "serviceInstanceOperations" },
  service_instance_close: { kind: "organization", collection: "serviceInstanceOperations" },
  save_classroom: { kind: "organization", collection: "classroomOperations" },
  save_household: { kind: "organization", collection: "familyOperations" },
  save_child_profile: { kind: "organization", collection: "familyOperations" },
  update_child_access_grant: { kind: "organization", collection: "familyOperations" },
  create_temporary_caregiver: { kind: "organization", collection: "familyOperations" },
  revoke_temporary_caregiver: { kind: "organization", collection: "familyOperations" },
  submit_family_change_request: { kind: "organization", collection: "familyOperations" },
  review_parent_registration: { kind: "organization", collection: "familyOperations" },
  review_family_change_request: { kind: "organization", collection: "familyOperations" },
  save_volunteer_profile: { kind: "organization", collection: "volunteerOperations" },
  save_volunteer_schedule_template: { kind: "organization", collection: "volunteerOperations" },
  save_volunteer_assignment: { kind: "organization", collection: "volunteerOperations" },
  respond_to_volunteer_assignment: { kind: "organization", collection: "volunteerOperations" },
  request_volunteer_substitute: { kind: "organization", collection: "volunteerOperations" },
  accept_volunteer_substitute: { kind: "organization", collection: "volunteerOperations" },
  record_volunteer_attendance: { kind: "organization", collection: "volunteerOperations" },
  generate_volunteer_schedule: { kind: "organization", collection: "volunteerOperations" },
  save_form_version: { kind: "organization", collection: "formOperations" },
  submit_form_response: { kind: "organization", collection: "formOperations" },
  revoke_form_consent: { kind: "organization", collection: "formOperations" },
  save_family_verification_policy: { kind: "organization", collection: "familyVerificationOperations" },
  complete_family_verification: { kind: "organization", collection: "familyVerificationOperations" },
  export_report: { kind: "organization", collection: "reportOperations" },
  review_migration: { kind: "organization", collection: "migrationOperations" },
  execute_migration_rehearsal: { kind: "organization", collection: "migrationOperations" },
  rollback_migration_rehearsal: { kind: "organization", collection: "migrationOperations" },
  review_community_post: { kind: "organization", collection: "communityOperations" },
  add_community_comment: { kind: "organization", collection: "communityOperations" },
  react_to_community_post: { kind: "organization", collection: "communityOperations" },
  respond_to_community_poll: { kind: "organization", collection: "communityOperations" },
  create_community_post: { kind: "organization", collection: "communityOperations" },
  upload_community_media: { kind: "organization", collection: "communityOperations" },
  save_community_resource: { kind: "organization", collection: "communityOperations" },
  review_community_resource: { kind: "organization", collection: "communityOperations" },
  register_notification_device: { kind: "organization", collection: "communityOperations" },
  unregister_notification_device: { kind: "organization", collection: "communityOperations" },
  save_organization_settings: { kind: "organization", collection: "organizationOperations" },
  update_staff_membership: { kind: "organization", collection: "memberOperations" },
  create_staff_invitation: { kind: "organization", collection: "invitationOperations" },
  cancel_staff_invitation: { kind: "organization", collection: "invitationOperations" },
  accept_staff_invitation: { kind: "organization", collection: "invitationOperations" },
  save_notification_preferences: { kind: "organization", collection: "communityOperations" },
  create_notification_delivery_job: { kind: "organization", collection: "notificationOperations" },
  process_notification_delivery_job: { kind: "organization", collection: "notificationOperations" },
  cancel_notification_delivery_job: { kind: "organization", collection: "notificationOperations" },
  upload_branding_asset: { kind: "organization", collection: "organizationOperations" },
  create_parent_assistance_request: { kind: "organization", collection: "parentAssistanceOperations" },
  update_parent_assistance_request: { kind: "organization", collection: "parentAssistanceOperations" },
  create_incident: { kind: "organization", collection: "incidentOperations" },
  update_incident: { kind: "organization", collection: "incidentOperations" },
  activate_emergency: { kind: "organization", collection: "emergencies" },
  reconcile_subject: { kind: "emergency", collection: "operations" },
  record_headcount: { kind: "emergency", collection: "operations" },
  update_emergency: { kind: "emergency", collection: "operations" },
  emergency_headcount: { kind: "emergency", collection: "operations" }
};

function commandMatches(record: DocumentData, command: OperationStatusCommand): boolean {
  const stored = String(record.command ?? record.action ?? "");
  if (stored === command) return true;
  if (command === "activate_emergency" && typeof record.activatedBy === "string") return true;
  if (command === "update_emergency" && typeof record.emergencyId === "string") return true;
  return command === "transition_attendance" && ["precheck", "arrive_on_site", "confirm_handoff", "request_pickup", "cancel_pickup_request", "complete_checkout", "cancel", "mark_no_show"].includes(stored);
}

export const getOperationStatus = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = GetOperationStatusInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Operation status input is invalid.", parsed.error.flatten());
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const membership = await organizationRef.collection("members").doc(uid).get();
  if (!membership.exists || membership.get("status") !== "active") throw new HttpsError("permission-denied", "Active organization membership is required.");

  const location = locations[input.command];
  let operation: DocumentSnapshot | null = null;
  if (location.kind === "organization") {
    operation = await organizationRef.collection(location.collection).doc(input.idempotencyKey).get();
  } else if (location.kind === "service") {
    if (!input.serviceInstanceId) throw new HttpsError("invalid-argument", "A service instance is required for this operation.");
    const serviceRef = organizationRef.collection("serviceInstances").doc(input.serviceInstanceId);
    const service = await serviceRef.get();
    if (!service.exists) throw new HttpsError("not-found", "The service instance was not found.");
    operation = await serviceRef.collection(location.collection).doc(input.idempotencyKey).get();
  } else {
    if (!input.emergencyId) throw new HttpsError("invalid-argument", "An emergency is required for this operation.");
    const emergencyRef = organizationRef.collection("emergencies").doc(input.emergencyId);
    const emergency = await emergencyRef.get();
    if (!emergency.exists) throw new HttpsError("not-found", "The emergency was not found.");
    operation = await emergencyRef.collection(location.collection).doc(input.idempotencyKey).get();
  }

  if (!operation.exists) return { status: "not_found" as const, command: input.command, idempotencyKey: input.idempotencyKey };
  const data = operation.data() ?? {};
  if (!commandMatches(data, input.command)) throw new HttpsError("failed-precondition", "The operation identifier is bound to a different command.");
  const isOwnerOrAdmin = Array.isArray(membership.get("roles")) && (membership.get("roles") as unknown[]).some((role) => role === "organization_owner" || role === "ministry_admin");
  const actorId = data.actorId ?? data.activatedBy;
  if (actorId !== uid && !isOwnerOrAdmin) throw new HttpsError("permission-denied", "Only the original actor or an authorized administrator may recover this operation.");
  return {
    status: "committed" as const,
    command: input.command,
    idempotencyKey: input.idempotencyKey,
    result: data.result ?? (input.command === "activate_emergency" ? { emergencyId: operation.id, status: data.status ?? "active", revision: data.revision ?? 1 } : null),
    committedAt: data.createdAt ?? null
  };
});
