import {
  AcceptVolunteerSubstituteInputSchema,
  GenerateVolunteerScheduleInputSchema,
  GetVolunteerOperationsInputSchema,
  RecordVolunteerAttendanceInputSchema,
  RequestVolunteerSubstituteInputSchema,
  RespondToVolunteerAssignmentInputSchema,
  SaveVolunteerAssignmentInputSchema,
  SaveVolunteerProfileInputSchema,
  SaveVolunteerScheduleTemplateInputSchema,
  VolunteerScheduleTemplateSchema,
  VolunteerProfileSchema,
  type VolunteerProfile
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp, type DocumentReference, type DocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import { DateTime } from "luxon";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

const adminRoles = new Set(["organization_owner", "ministry_admin"]);
const activeAssignmentStatuses = new Set(["draft", "published", "accepted"]);

function asIso(value: unknown): string | null {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return typeof value === "string" ? value : null;
}

function mustIso(value: unknown, label: string): string {
  const iso = asIso(value);
  if (!iso) throw new HttpsError("failed-precondition", `${label} is unavailable.`);
  return iso;
}

function isAdmin(membership: { roles: readonly string[] }): boolean {
  return membership.roles.some((role) => adminRoles.has(role));
}

function isCurrentClearance(profile: VolunteerProfile, serviceStart: Date): boolean {
  if (profile.status !== "active" || profile.clearanceStatus !== "current") return false;
  return profile.clearanceExpiresAt === null || new Date(profile.clearanceExpiresAt) > serviceStart;
}

function hasAvailability(profile: VolunteerProfile, serviceStart: Date, serviceTimeZone: string): boolean {
  const local = DateTime.fromJSDate(serviceStart, { zone: serviceTimeZone });
  if (!local.isValid || profile.unavailableDates.includes(local.toISODate() ?? "")) return false;
  const minutes = local.hour * 60 + local.minute;
  return profile.recurringAvailability.some((slot) => {
    const start = Number(slot.startTime.slice(0, 2)) * 60 + Number(slot.startTime.slice(3));
    const end = Number(slot.endTime.slice(0, 2)) * 60 + Number(slot.endTime.slice(3));
    return slot.weekday === local.weekday && start <= minutes && minutes < end;
  });
}

function eligibleForAssignment(
  profile: VolunteerProfile,
  classroomId: string,
  serviceStart: Date,
  serviceTimeZone: string
): string | null {
  if (!isCurrentClearance(profile, serviceStart)) return "The volunteer does not have current clearance for this service.";
  if (profile.qualifications.some((qualification) => qualification.expiresAt !== null && new Date(qualification.expiresAt) <= serviceStart)) return "A required volunteer qualification has expired.";
  if (profile.training.some((training) => training.expiresAt !== null && new Date(training.expiresAt) <= serviceStart)) return "Required volunteer training has expired.";
  if (!profile.assignedClassroomIds.includes(classroomId)) return "The volunteer is not approved for this classroom.";
  if (!hasAvailability(profile, serviceStart, serviceTimeZone)) return "The volunteer is unavailable at this service time.";
  return null;
}

async function requireVolunteerFeature(
  transaction: Transaction,
  organizationRef: DocumentReference,
  feature: "volunteers" | "scheduling"
): Promise<void> {
  await requireFeatureEnabled(transaction, organizationRef, feature);
}

async function readVolunteerProfile(transaction: Transaction, organizationRef: DocumentReference, userId: string): Promise<{ ref: DocumentReference; snapshot: DocumentSnapshot; profile: VolunteerProfile }> {
  const ref = organizationRef.collection("volunteers").doc(userId);
  const snapshot = await transaction.get(ref);
  if (!snapshot.exists) throw new HttpsError("failed-precondition", "A volunteer profile is required before scheduling.");
  const profile = VolunteerProfileSchema.parse(snapshot.data());
  return { ref, snapshot, profile };
}

function operationResult(operation: DocumentSnapshot): Record<string, unknown> {
  return operation.get("result") as Record<string, unknown>;
}

export const getVolunteerOperations = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = GetVolunteerOperationsInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Volunteer schedule details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "schedules.read");
    await requireVolunteerFeature(transaction, organizationRef, "volunteers");
    await requireVolunteerFeature(transaction, organizationRef, "scheduling");
    const administrator = isAdmin(membership);
    const volunteerSnapshots = administrator
      ? await transaction.get(organizationRef.collection("volunteers").orderBy("displayName").limit(200))
      : await transaction.getAll(organizationRef.collection("volunteers").doc(request.auth!.uid));
    const volunteerDocs = Array.isArray(volunteerSnapshots) ? volunteerSnapshots : volunteerSnapshots.docs;
    const volunteers = volunteerDocs.filter((snapshot) => snapshot.exists).map((snapshot) => {
      const data = snapshot.data() as Record<string, unknown>;
      return {
        id: snapshot.id,
        displayName: String(data.displayName ?? snapshot.id),
        email: administrator ? String(data.email ?? "") : snapshot.id === request.auth!.uid ? String(data.email ?? "") : "",
        phone: administrator || snapshot.id === request.auth!.uid ? String(data.phone ?? "") : "",
        status: String(data.status ?? "inactive"),
        clearanceStatus: String(data.clearanceStatus ?? "pending"),
        clearanceExpiresAt: asIso(data.clearanceExpiresAt),
        qualifications: administrator || snapshot.id === request.auth!.uid ? (data.qualifications ?? []) : [],
        training: administrator || snapshot.id === request.auth!.uid ? (data.training ?? []) : [],
        recurringAvailability: snapshot.id === request.auth!.uid || administrator ? (data.recurringAvailability ?? []) : [],
        unavailableDates: snapshot.id === request.auth!.uid || administrator ? (data.unavailableDates ?? []) : [],
        assignedClassroomIds: administrator || snapshot.id === request.auth!.uid ? (data.assignedClassroomIds ?? []) : [],
        revision: Number(data.revision ?? 0)
      };
    });
    const assignmentQuery = administrator
      ? organizationRef.collection("volunteerAssignments").orderBy("serviceStartsAt").limit(300)
      : organizationRef.collection("volunteerAssignments").where("volunteerId", "==", request.auth!.uid).orderBy("serviceStartsAt").limit(100);
    const assignmentSnapshots = await transaction.get(assignmentQuery);
    const assignments: Array<Record<string, unknown> & { id: string; serviceStartsAt: string | null; serviceEndsAt: string | null }> = assignmentSnapshots.docs.filter((snapshot) => snapshot.exists).map((snapshot) => ({ id: snapshot.id, ...snapshot.data(), serviceStartsAt: asIso(snapshot.get("serviceStartsAt")), serviceEndsAt: asIso(snapshot.get("serviceEndsAt")) }));
    const templateQuery = administrator
      ? organizationRef.collection("volunteerScheduleTemplates").orderBy("startsOn").limit(100)
      : organizationRef.collection("volunteerScheduleTemplates").where("volunteerId", "==", request.auth!.uid).limit(50);
    const templateSnapshots = await transaction.get(templateQuery);
    const templates = templateSnapshots.docs.map((snapshot) => ({ id: snapshot.id, ...snapshot.data() }));
    const notificationSnapshots = await transaction.get(organizationRef.collection("volunteerNotifications").where("recipientId", "==", request.auth!.uid).limit(50));
    const notifications = notificationSnapshots.docs.map((snapshot) => ({ id: snapshot.id, ...snapshot.data() }));
    const serviceQuery = organizationRef.collection("serviceInstances").orderBy("startsAt").limit(100);
    const serviceSnapshots = await transaction.get(serviceQuery);
    const services = serviceSnapshots.docs.filter((snapshot) => snapshot.exists && snapshot.get("status") !== "cancelled").map((snapshot) => ({ id: snapshot.id, name: String(snapshot.get("name") ?? snapshot.id), status: String(snapshot.get("status") ?? "scheduled"), startsAt: mustIso(snapshot.get("startsAt"), "Service start"), timeZone: String(snapshot.get("timeZone") ?? "UTC"), classroomIds: ((snapshot.get("configurationSnapshot.classroomIds") as string[] | undefined) ?? []) }));
    const classroomSnapshots = administrator
      ? await transaction.get(organizationRef.collection("classrooms").orderBy("name").limit(100))
      : await transaction.getAll(...membership.assignedClassroomIds.map((id) => organizationRef.collection("classrooms").doc(id)));
    const classroomDocs = Array.isArray(classroomSnapshots) ? classroomSnapshots : classroomSnapshots.docs;
    const classrooms = classroomDocs.filter((snapshot) => snapshot.exists && snapshot.get("status") === "active").map((snapshot) => ({ id: snapshot.id, name: String(snapshot.get("name") ?? snapshot.id), minimumStaffing: Number(snapshot.get("minimumStaffing") ?? 0), assignedTeacherIds: snapshot.get("assignedTeacherIds") ?? [] }));
    const staffing = services.flatMap((service) => classrooms.filter((classroom) => service.classroomIds.includes(classroom.id)).map((classroom) => ({
      serviceInstanceId: service.id,
      classroomId: classroom.id,
      required: classroom.minimumStaffing,
      assigned: assignments.filter((assignment) => assignment.serviceInstanceId === service.id && assignment.classroomId === classroom.id && ["published", "accepted"].includes(String(assignment.status))).length,
      ready: assignments.filter((assignment) => assignment.serviceInstanceId === service.id && assignment.classroomId === classroom.id && ["published", "accepted"].includes(String(assignment.status))).length >= classroom.minimumStaffing
    })));
    const substituteSnapshots = administrator
      ? await transaction.get(organizationRef.collection("volunteerSubstituteRequests").where("status", "==", "open").limit(100))
      : await transaction.get(organizationRef.collection("volunteerSubstituteRequests").where("requestedBy", "==", request.auth!.uid).where("status", "==", "open").limit(50));
    const substituteRequests = substituteSnapshots.docs.map((snapshot) => ({ id: snapshot.id, ...snapshot.data() }));
    return { volunteers, assignments, templates, notifications, services, classrooms, staffing, substituteRequests, viewer: { userId: request.auth!.uid, administrator } };
  });
});

export const saveVolunteerProfile = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SaveVolunteerProfileInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Volunteer profile details are invalid.", parsed.error.flatten());
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const operationRef = organizationRef.collection("volunteerOperations").doc(input.idempotencyKey);
  const command = "save_volunteer_profile";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    const actor = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "schedules.read");
    await requireVolunteerFeature(transaction, organizationRef, "volunteers");
    const administrator = isAdmin(actor);
    if (!administrator && input.userId !== request.auth!.uid) throw new HttpsError("permission-denied", "Volunteers may edit only their own availability.");
    const targetMembershipRef = organizationRef.collection("members").doc(input.userId);
    const targetMembership = await transaction.get(targetMembershipRef);
    if (!targetMembership.exists || targetMembership.get("status") !== "active" || !(targetMembership.get("roles") as string[]).includes("volunteer")) throw new HttpsError("failed-precondition", "An active volunteer membership is required.");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const profileRef = organizationRef.collection("volunteers").doc(input.userId);
    const existing = await transaction.get(profileRef);
    const previous = existing.exists ? VolunteerProfileSchema.parse(existing.data()) : null;
    if (input.expectedRevision !== undefined && (previous?.revision ?? 0) !== input.expectedRevision) throw new HttpsError("aborted", "The volunteer profile changed. Reload before saving.");
    if (!administrator && previous && (input.profile.status !== previous.status || input.profile.clearanceStatus !== previous.clearanceStatus || input.profile.clearanceExpiresAt !== previous.clearanceExpiresAt || JSON.stringify(input.profile.qualifications) !== JSON.stringify(previous.qualifications) || JSON.stringify(input.profile.training) !== JSON.stringify(previous.training) || JSON.stringify(input.profile.assignedClassroomIds) !== JSON.stringify(previous.assignedClassroomIds))) throw new HttpsError("permission-denied", "Only administrators may change clearance, training, qualifications, or classroom approval.");
    const membershipClassrooms = (targetMembership.get("assignedClassroomIds") as string[] | undefined) ?? [];
    if (input.profile.assignedClassroomIds.some((id) => !membershipClassrooms.includes(id))) throw new HttpsError("permission-denied", "Volunteer classroom approval must match organization membership.");
    const profile = { organizationId: input.organizationId, userId: input.userId, ...input.profile, revision: (previous?.revision ?? 0) + 1 };
    VolunteerProfileSchema.parse(profile);
    const result = { userId: input.userId, revision: profile.revision, alreadySaved: false };
    transaction.set(profileRef, { ...profile, updatedAt: FieldValue.serverTimestamp(), updatedBy: request.auth!.uid });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`volunteer-profile-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "volunteers", action: existing.exists ? "volunteer_profile_updated" : "volunteer_profile_created", actorId: request.auth!.uid, targetType: "volunteer", targetId: input.userId, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});

export const saveVolunteerScheduleTemplate = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SaveVolunteerScheduleTemplateInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Volunteer schedule template details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const templateId = input.templateId ?? `template-${input.idempotencyKey.slice(0, 12)}`;
  const templateRef = organizationRef.collection("volunteerScheduleTemplates").doc(templateId);
  const operationRef = organizationRef.collection("volunteerOperations").doc(input.idempotencyKey);
  const command = "save_volunteer_schedule_template";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    const actor = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "schedules.manage");
    await requireVolunteerFeature(transaction, organizationRef, "scheduling");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const existing = await transaction.get(templateRef);
    if (input.expectedRevision !== undefined && Number(existing.get("revision") ?? 0) !== input.expectedRevision) throw new HttpsError("aborted", "The schedule template changed. Reload before saving.");
    const volunteer = await readVolunteerProfile(transaction, organizationRef, input.volunteerId);
    if (!isAdmin(actor) && input.volunteerId !== request.auth!.uid) throw new HttpsError("permission-denied", "Only administrators may manage another volunteer's template.");
    if (!volunteer.profile.assignedClassroomIds.includes(input.template.classroomId)) throw new HttpsError("permission-denied", "The volunteer is not approved for this classroom.");
    const template = { organizationId: input.organizationId, volunteerId: input.volunteerId, ...input.template, revision: Number(existing.get("revision") ?? 0) + 1 };
    const templateValidation = VolunteerScheduleTemplateSchema.safeParse(template);
    if (!templateValidation.success) throw new HttpsError("invalid-argument", "Volunteer schedule template details are invalid.");
    const result = { templateId, revision: template.revision, alreadySaved: false };
    transaction.set(templateRef, { ...template, updatedAt: FieldValue.serverTimestamp(), updatedBy: request.auth!.uid });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`volunteer-template-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "volunteers", action: "volunteer_schedule_template_saved", actorId: request.auth!.uid, targetType: "volunteer_schedule_template", targetId: templateId, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});

export const generateVolunteerSchedule = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = GenerateVolunteerScheduleInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Volunteer schedule generation details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const operationRef = organizationRef.collection("volunteerOperations").doc(input.idempotencyKey);
  const command = "generate_volunteer_schedule";
  const hash = requestHash(request.auth!.uid, command, input);

  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "schedules.manage");
    await requireVolunteerFeature(transaction, organizationRef, "scheduling");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) {
      assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash });
      return operationResult(existingOperation);
    }

    const [templateSnapshot, serviceSnapshot] = await Promise.all([
      transaction.get(organizationRef.collection("volunteerScheduleTemplates").where("status", "==", "active").limit(200)),
      transaction.get(organizationRef.collection("serviceInstances").orderBy("startsAt").limit(200))
    ]);
    const templates = templateSnapshot.docs;
    const services = serviceSnapshot.docs.filter((service) => service.exists && !["cancelled", "closed"].includes(String(service.get("status"))));
    const profileCache = new Map<string, VolunteerProfile>();
    const classroomCache = new Map<string, DocumentSnapshot>();
    const skipped: Array<{ templateId: string; serviceInstanceId: string; reason: string }> = [];
    const candidates: Array<{ assignmentRef: DocumentReference; data: Record<string, unknown> }> = [];

    for (const template of templates) {
      const templateData = template.data();
      const volunteerId = String(templateData.volunteerId ?? "");
      const classroomId = String(templateData.classroomId ?? "");
      let profile = profileCache.get(volunteerId);
      if (!profile) {
        const profileSnapshot = await transaction.get(organizationRef.collection("volunteers").doc(volunteerId));
        if (!profileSnapshot.exists) { skipped.push({ templateId: template.id, serviceInstanceId: "range", reason: "Volunteer profile is unavailable." }); continue; }
        profile = VolunteerProfileSchema.parse(profileSnapshot.data());
        profileCache.set(volunteerId, profile);
      }
      let classroom = classroomCache.get(classroomId);
      if (!classroom) {
        classroom = await transaction.get(organizationRef.collection("classrooms").doc(classroomId));
        classroomCache.set(classroomId, classroom);
      }
      if (!classroom.exists || classroom.get("status") !== "active") { skipped.push({ templateId: template.id, serviceInstanceId: "range", reason: "Classroom is not active." }); continue; }

      for (const service of services) {
        const startsAt = new Date(mustIso(service.get("startsAt"), "Service start"));
        const timeZone = String(service.get("timeZone") ?? "UTC");
        const localDate = DateTime.fromJSDate(startsAt, { zone: timeZone }).toISODate();
        const local = DateTime.fromJSDate(startsAt, { zone: timeZone });
        if (!localDate || localDate < input.fromDate || localDate > input.toDate) continue;
        if (local.weekday !== Number(templateData.weekday)) continue;
        const startsOn = String(templateData.startsOn ?? "");
        const endsOn = templateData.endsOn ? String(templateData.endsOn) : null;
        if (localDate < startsOn || (endsOn && localDate > endsOn)) continue;
        const classroomIds = (service.get("configurationSnapshot.classroomIds") as string[] | undefined) ?? [];
        if (!classroomIds.includes(classroomId)) { skipped.push({ templateId: template.id, serviceInstanceId: service.id, reason: "Classroom is unavailable for this service." }); continue; }
        const eligibilityError = eligibleForAssignment(profile, classroomId, startsAt, timeZone);
        if (eligibilityError) { skipped.push({ templateId: template.id, serviceInstanceId: service.id, reason: eligibilityError }); continue; }
        const durationMinutes = Number(service.get("configurationSnapshot.durationMinutes") ?? 90);
        const serviceEndsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);
        const assignmentId = `template-${template.id}-${service.id}`;
        candidates.push({
          assignmentRef: organizationRef.collection("volunteerAssignments").doc(assignmentId),
          data: {
            organizationId: input.organizationId,
            serviceInstanceId: service.id,
            classroomId,
            volunteerId,
            role: String(templateData.role ?? "Volunteer"),
            status: "draft",
            serviceName: String(service.get("name") ?? service.id),
            classroomName: String(classroom.get("name") ?? classroomId),
            serviceStartsAt: Timestamp.fromDate(startsAt),
            serviceEndsAt: Timestamp.fromDate(serviceEndsAt),
            attendanceStatus: "unrecorded",
            revision: 1,
            respondedAt: null,
            respondedBy: null,
            generatedFromTemplateId: template.id,
            generatedAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
            updatedBy: request.auth!.uid
          }
        });
      }
    }

    const existingAssignments = candidates.length ? await transaction.getAll(...candidates.map((candidate) => candidate.assignmentRef)) : [];
    const assignmentSnapshot = await transaction.get(organizationRef.collection("volunteerAssignments").limit(400));
    const existingActiveAssignments = assignmentSnapshot.docs.filter((candidate) => activeAssignmentStatuses.has(String(candidate.get("status"))));
    let generated = 0;
    let existing = 0;
    const existingByPath = new Map(existingAssignments.map((snapshot) => [snapshot.ref.path, snapshot]));
    for (const candidate of candidates) {
      if (existingByPath.get(candidate.assignmentRef.path)?.exists) { existing += 1; continue; }
      const candidateStart = (candidate.data.serviceStartsAt as Timestamp).toMillis();
      const candidateEnd = (candidate.data.serviceEndsAt as Timestamp).toMillis();
      const conflict = existingActiveAssignments.some((current) => current.get("volunteerId") === candidate.data.volunteerId && current.id !== candidate.assignmentRef.id && current.get("serviceStartsAt") instanceof Timestamp && current.get("serviceEndsAt") instanceof Timestamp && (current.get("serviceStartsAt") as Timestamp).toMillis() < candidateEnd && (current.get("serviceEndsAt") as Timestamp).toMillis() > candidateStart);
      if (conflict) { skipped.push({ templateId: String(candidate.data.generatedFromTemplateId ?? "unknown"), serviceInstanceId: String(candidate.data.serviceInstanceId), reason: "The volunteer already has an overlapping assignment." }); continue; }
      transaction.create(candidate.assignmentRef, candidate.data);
      generated += 1;
    }
    const result = { generated, existing, skipped: skipped.slice(0, 100) };
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`volunteer-schedule-generation-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "volunteers", action: "volunteer_schedule_generated", actorId: request.auth!.uid, targetType: "volunteer_schedule_range", targetId: `${input.fromDate}:${input.toDate}`, generated, existing, skipped: result.skipped.length, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});

export const saveVolunteerAssignment = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SaveVolunteerAssignmentInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Volunteer assignment details are invalid.", parsed.error.flatten());
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const assignmentId = input.assignmentId ?? `assignment-${input.idempotencyKey.slice(0, 12)}`;
  const assignmentRef = organizationRef.collection("volunteerAssignments").doc(assignmentId);
  const operationRef = organizationRef.collection("volunteerOperations").doc(input.idempotencyKey);
  const command = "save_volunteer_assignment";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "schedules.manage");
    await requireVolunteerFeature(transaction, organizationRef, "scheduling");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return operationResult(existingOperation); }
    if (!new Set(["draft", "published"]).has(input.assignment.status)) throw new HttpsError("invalid-argument", "Assignment acceptance is controlled by the volunteer response workflow.");
    const existing = await transaction.get(assignmentRef);
    if (input.expectedRevision !== undefined && Number(existing.get("revision") ?? 0) !== input.expectedRevision) throw new HttpsError("aborted", "The assignment changed. Reload before saving.");
    const serviceRef = organizationRef.collection("serviceInstances").doc(input.assignment.serviceInstanceId);
    const classroomRef = organizationRef.collection("classrooms").doc(input.assignment.classroomId);
    const [service, classroom, volunteer] = await Promise.all([transaction.get(serviceRef), transaction.get(classroomRef), readVolunteerProfile(transaction, organizationRef, input.assignment.volunteerId)]);
    if (!service.exists || ["cancelled", "closed"].includes(String(service.get("status")))) throw new HttpsError("failed-precondition", "The service is not available for scheduling.");
    if (!classroom.exists || classroom.get("status") !== "active") throw new HttpsError("failed-precondition", "The classroom is not active.");
    const configuredClassrooms = (service.get("configurationSnapshot.classroomIds") as string[] | undefined) ?? [];
    if (!configuredClassrooms.includes(input.assignment.classroomId)) throw new HttpsError("failed-precondition", "The classroom is not available for this service.");
    const serviceStart = new Date(mustIso(service.get("startsAt"), "Service start"));
    const serviceEnd = new Date(input.assignment.serviceEndsAt);
    if (!(serviceEnd > serviceStart)) throw new HttpsError("invalid-argument", "The assignment end must follow the service start.");
    const eligibilityError = eligibleForAssignment(volunteer.profile, input.assignment.classroomId, serviceStart, String(service.get("timeZone") ?? "UTC"));
    if (input.assignment.status === "published" && eligibilityError) throw new HttpsError("failed-precondition", eligibilityError);
    const conflicts = await transaction.get(organizationRef.collection("volunteerAssignments").where("volunteerId", "==", input.assignment.volunteerId).limit(200));
    const conflict = conflicts.docs.some((candidate) => candidate.id !== assignmentId && activeAssignmentStatuses.has(String(candidate.get("status"))) && new Date(mustIso(candidate.get("serviceStartsAt"), "Assignment start")) < serviceEnd && new Date(mustIso(candidate.get("serviceEndsAt"), "Assignment end")) > serviceStart);
    if (conflict) throw new HttpsError("already-exists", "The volunteer already has an overlapping assignment.");
    const assignment = { organizationId: input.organizationId, ...input.assignment, attendanceStatus: input.assignment.attendanceStatus ?? "unrecorded", revision: Number(existing.get("revision") ?? 0) + 1, respondedAt: existing.get("respondedAt") ?? null, respondedBy: existing.get("respondedBy") ?? null };
    const result = { assignmentId, revision: assignment.revision, status: assignment.status, eligibilityWarning: eligibilityError, alreadySaved: false };
    transaction.set(assignmentRef, { ...assignment, serviceStartsAt: Timestamp.fromDate(serviceStart), serviceEndsAt: Timestamp.fromDate(serviceEnd), updatedAt: FieldValue.serverTimestamp(), updatedBy: request.auth!.uid });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`volunteer-assignment-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "volunteers", action: existing.exists ? "volunteer_assignment_updated" : "volunteer_assignment_created", actorId: request.auth!.uid, targetType: "volunteer_assignment", targetId: assignmentId, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});

export const respondToVolunteerAssignment = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = RespondToVolunteerAssignmentInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Volunteer assignment response is invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const assignmentRef = organizationRef.collection("volunteerAssignments").doc(input.assignmentId);
  const operationRef = organizationRef.collection("volunteerOperations").doc(input.idempotencyKey);
  const command = "respond_to_volunteer_assignment";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "schedules.read");
    await requireVolunteerFeature(transaction, organizationRef, "scheduling");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const assignment = await transaction.get(assignmentRef);
    if (!assignment.exists) throw new HttpsError("not-found", "Assignment not found.");
    if (!isAdmin(membership) && assignment.get("volunteerId") !== request.auth!.uid) throw new HttpsError("permission-denied", "This assignment is not yours.");
    if (Number(assignment.get("revision") ?? 0) !== input.expectedRevision) throw new HttpsError("aborted", "The assignment changed. Reload before responding.");
    if (assignment.get("status") !== "published") throw new HttpsError("failed-precondition", "Only published assignments can receive a response.");
    if (input.response === "accept") {
      const volunteer = await readVolunteerProfile(transaction, organizationRef, String(assignment.get("volunteerId")));
      const service = await transaction.get(organizationRef.collection("serviceInstances").doc(String(assignment.get("serviceInstanceId"))));
      const error = eligibleForAssignment(volunteer.profile, String(assignment.get("classroomId")), new Date(mustIso(service.get("startsAt"), "Service start")), String(service.get("timeZone") ?? "UTC"));
      if (error) throw new HttpsError("failed-precondition", error);
    }
    const status = input.response === "accept" ? "accepted" : "rejected";
    const result = { assignmentId: assignment.id, status, revision: Number(assignment.get("revision") ?? 0) + 1, alreadyResponded: false };
    transaction.update(assignmentRef, { status, revision: result.revision, respondedAt: FieldValue.serverTimestamp(), respondedBy: request.auth!.uid, responseReason: input.reason ?? null, updatedAt: FieldValue.serverTimestamp() });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`volunteer-response-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "volunteers", action: `volunteer_assignment_${status}`, actorId: request.auth!.uid, targetType: "volunteer_assignment", targetId: assignment.id, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});

export const requestVolunteerSubstitute = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = RequestVolunteerSubstituteInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Substitute request is invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const requestRef = organizationRef.collection("volunteerSubstituteRequests").doc(input.idempotencyKey);
  const operationRef = organizationRef.collection("volunteerOperations").doc(input.idempotencyKey);
  const command = "request_volunteer_substitute";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "schedules.read");
    await requireVolunteerFeature(transaction, organizationRef, "scheduling");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const assignmentRef = organizationRef.collection("volunteerAssignments").doc(input.assignmentId);
    const assignment = await transaction.get(assignmentRef);
    if (!assignment.exists || (!isAdmin(membership) && assignment.get("volunteerId") !== request.auth!.uid)) throw new HttpsError("permission-denied", "You cannot request a substitute for this assignment.");
    if (!["published", "accepted"].includes(String(assignment.get("status")))) throw new HttpsError("failed-precondition", "Only an active assignment can request a substitute.");
    const result = { requestId: requestRef.id, status: "open", alreadyRequested: false };
    transaction.create(requestRef, { organizationId: input.organizationId, assignmentId: input.assignmentId, requestedBy: request.auth!.uid, reason: input.reason, status: "open", revision: 1, createdAt: FieldValue.serverTimestamp() });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`volunteer-substitute-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "volunteers", action: "volunteer_substitute_requested", actorId: request.auth!.uid, targetType: "volunteer_substitute_request", targetId: requestRef.id, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});

export const acceptVolunteerSubstitute = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = AcceptVolunteerSubstituteInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Substitute acceptance is invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const requestRef = organizationRef.collection("volunteerSubstituteRequests").doc(input.requestId);
  const operationRef = organizationRef.collection("volunteerOperations").doc(input.idempotencyKey);
  const command = "accept_volunteer_substitute";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "schedules.read");
    await requireVolunteerFeature(transaction, organizationRef, "scheduling");
    if (isAdmin(membership)) throw new HttpsError("failed-precondition", "An administrator cannot accept a substitute assignment as a volunteer.");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const substitute = await transaction.get(requestRef);
    if (!substitute.exists || substitute.get("status") !== "open") throw new HttpsError("aborted", "This substitute request is no longer open.");
    if (Number(substitute.get("revision") ?? 0) !== input.expectedRevision) throw new HttpsError("aborted", "The substitute request changed. Reload before accepting.");
    const assignmentRef = organizationRef.collection("volunteerAssignments").doc(String(substitute.get("assignmentId")));
    const assignment = await transaction.get(assignmentRef);
    const volunteer = await readVolunteerProfile(transaction, organizationRef, request.auth!.uid);
    const service = await transaction.get(organizationRef.collection("serviceInstances").doc(String(assignment.get("serviceInstanceId"))));
    const serviceStart = new Date(mustIso(service.get("startsAt"), "Service start"));
    const error = eligibleForAssignment(volunteer.profile, String(assignment.get("classroomId")), serviceStart, String(service.get("timeZone") ?? "UTC"));
    if (error) throw new HttpsError("failed-precondition", error);
    const conflicts = await transaction.get(organizationRef.collection("volunteerAssignments").where("volunteerId", "==", request.auth!.uid).limit(200));
    const start = serviceStart.getTime();
    const end = new Date(mustIso(assignment.get("serviceEndsAt"), "Service end")).getTime();
    if (conflicts.docs.some((candidate) => candidate.id !== assignment.id && activeAssignmentStatuses.has(String(candidate.get("status"))) && new Date(mustIso(candidate.get("serviceStartsAt"), "Assignment start")).getTime() < end && new Date(mustIso(candidate.get("serviceEndsAt"), "Assignment end")).getTime() > start)) throw new HttpsError("already-exists", "You already have an overlapping assignment.");
    const result = { requestId: requestRef.id, assignmentId: assignment.id, volunteerId: request.auth!.uid, status: "accepted", revision: Number(substitute.get("revision")) + 1, alreadyAccepted: false };
    transaction.update(assignmentRef, { volunteerId: request.auth!.uid, status: "accepted", revision: Number(assignment.get("revision") ?? 0) + 1, respondedAt: FieldValue.serverTimestamp(), respondedBy: request.auth!.uid, updatedAt: FieldValue.serverTimestamp() });
    transaction.update(requestRef, { status: "accepted", acceptedBy: request.auth!.uid, revision: result.revision, acceptedAt: FieldValue.serverTimestamp() });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`volunteer-substitute-accept-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "volunteers", action: "volunteer_substitute_accepted", actorId: request.auth!.uid, targetType: "volunteer_assignment", targetId: assignment.id, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});

export const recordVolunteerAttendance = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = RecordVolunteerAttendanceInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Volunteer attendance details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const assignmentRef = organizationRef.collection("volunteerAssignments").doc(input.assignmentId);
  const operationRef = organizationRef.collection("volunteerOperations").doc(input.idempotencyKey);
  const command = "record_volunteer_attendance";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "volunteers.manage");
    await requireVolunteerFeature(transaction, organizationRef, "volunteers");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const assignment = await transaction.get(assignmentRef);
    if (!assignment.exists || !["accepted", "published"].includes(String(assignment.get("status")))) throw new HttpsError("failed-precondition", "Only an active assignment can receive an attendance record.");
    if (Number(assignment.get("revision") ?? 0) !== input.expectedRevision) throw new HttpsError("aborted", "The assignment changed. Reload before recording attendance.");
    const result = { assignmentId: assignment.id, attendanceStatus: input.attendanceStatus, revision: Number(assignment.get("revision") ?? 0) + 1, alreadyRecorded: false };
    transaction.update(assignmentRef, { attendanceStatus: input.attendanceStatus, attendanceNote: input.note ?? null, attendanceRecordedAt: FieldValue.serverTimestamp(), attendanceRecordedBy: request.auth!.uid, revision: result.revision, updatedAt: FieldValue.serverTimestamp() });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`volunteer-attendance-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "volunteers", action: "volunteer_attendance_recorded", actorId: request.auth!.uid, targetType: "volunteer_assignment", targetId: assignment.id, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});
