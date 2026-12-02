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
  UpdateParentAssistanceRequestInput
} from "@griggs-kids/domain";
import { httpsCallable } from "firebase/functions";

import { getFirebaseServices } from "./client";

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
