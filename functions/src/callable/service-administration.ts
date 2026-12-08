import {
  SaveServiceDefinitionInputSchema,
  ServiceDefinitionSchema,
  ServiceInstanceCommandInputSchema,
  type ServiceDefinition
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { DateTime } from "luxon";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

const activeAttendanceStates = new Set([
  "pre_checked_in",
  "checked_in",
  "present",
  "pickup_requested"
]);

function validateTimeZone(timeZone: string): void {
  if (!DateTime.now().setZone(timeZone).isValid) {
    throw new HttpsError("invalid-argument", "The service time zone is not recognized.");
  }
}

function definitionId(input: { serviceDefinitionId?: string | undefined }, fallback: string): string {
  return input.serviceDefinitionId ?? `service-${fallback.slice(0, 12)}`;
}

function occurrenceDates(definition: ServiceDefinition): string[] {
  const start = DateTime.fromISO(definition.startDate, { zone: definition.timeZone }).startOf("day");
  if (!start.isValid) throw new HttpsError("invalid-argument", "The service start date is invalid.");
  if (definition.endDate && definition.endDate < definition.startDate) {
    throw new HttpsError("invalid-argument", "The service end date must be on or after its start date.");
  }
  if (definition.kind === "recurring") {
    if (!definition.recurrence || start.weekday !== definition.recurrence.weekday) {
      throw new HttpsError("invalid-argument", "The first recurring date must match its weekday.");
    }
  }

  const dates: string[] = [];
  const exceptions = new Map(definition.exceptions.map((exception) => [exception.date, exception.status]));
  const count = definition.kind === "one_time" ? 1 : 12;
  for (let index = 0; index < (definition.kind === "one_time" ? 1 : 52) && dates.length < count; index += 1) {
    const candidate = definition.kind === "one_time"
      ? start
      : start.plus({ weeks: index * (definition.recurrence?.interval ?? 1) });
    const date = candidate.toISODate();
    if (!date || (definition.endDate && date > definition.endDate)) break;
    if (exceptions.get(date) !== "cancelled" && exceptions.get(date) !== "skipped") dates.push(date);
  }
  if (dates.length === 0) throw new HttpsError("failed-precondition", "The service has no active occurrences.");
  return dates;
}

function instanceForDate(
  organizationId: string,
  serviceDefinitionId: string,
  definition: ServiceDefinition,
  date: string,
  now: DateTime
): { id: string; data: Record<string, unknown> } {
  const startsAt = DateTime.fromISO(`${date}T${definition.startTime}`, { zone: definition.timeZone });
  if (!startsAt.isValid) throw new HttpsError("invalid-argument", "The service local date or time is invalid.");
  const windows = definition.windows;
  const checkInOpensAt = startsAt.minus({ minutes: windows.checkInOpenMinutesBefore });
  const checkInClosesAt = startsAt.plus({ minutes: windows.checkInCloseMinutesAfter });
  const pickupOpensAt = startsAt.plus({ minutes: windows.pickupOpenMinutesAfter });
  const pickupClosesAt = startsAt.plus({ minutes: windows.pickupCloseMinutesAfter });
  const isOpen = now >= checkInOpensAt && now <= pickupClosesAt;
  const id = `${serviceDefinitionId}-${date}`;
  return {
    id,
    data: {
      organizationId,
      name: definition.name,
      timeZone: definition.timeZone,
      startsAt: Timestamp.fromMillis(startsAt.toUTC().toMillis()),
      checkInOpensAt: Timestamp.fromMillis(checkInOpensAt.toUTC().toMillis()),
      checkInClosesAt: Timestamp.fromMillis(checkInClosesAt.toUTC().toMillis()),
      pickupOpensAt: Timestamp.fromMillis(pickupOpensAt.toUTC().toMillis()),
      pickupClosesAt: Timestamp.fromMillis(pickupClosesAt.toUTC().toMillis()),
      status: isOpen ? "open" : "scheduled",
      sourceDefinitionId: serviceDefinitionId,
      configurationSnapshot: {
        classroomIds: definition.classroomIds,
        durationMinutes: definition.durationMinutes,
        preCheckInOpensAt: Timestamp.fromMillis(
          startsAt.minus({ minutes: windows.preCheckInOpenMinutesBefore }).toUTC().toMillis()
        ),
        windows,
        lateArrivalPolicy: definition.lateArrivalPolicy,
        administrativeExceptionsAllowed: definition.administrativeExceptionsAllowed,
        occurrenceDate: date
      },
      generatedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    }
  };
}

async function assertClassrooms(
  transaction: Transaction,
  organizationRef: DocumentReference,
  classroomIds: string[]
): Promise<void> {
  for (const classroomId of classroomIds) {
    const snapshot = await transaction.get(organizationRef.collection("classrooms").doc(classroomId));
    if (!snapshot.exists || snapshot.get("status") !== "active") {
      throw new HttpsError("failed-precondition", `Classroom ${classroomId} is unavailable.`);
    }
  }
}

export const saveServiceDefinition = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SaveServiceDefinitionInputSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError("invalid-argument", "Service configuration is invalid.", parsed.error.flatten());
  }
  const input = parsed.data;
  const definition = ServiceDefinitionSchema.parse({
    organizationId: input.organizationId,
    ...input.definition
  });
  validateTimeZone(definition.timeZone);
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const operationRef = organizationRef.collection("serviceDefinitionOperations").doc(input.idempotencyKey);
  const command = "save_service_definition";
  const hash = requestHash(request.auth!.uid, command, input);
  const serviceDefinitionId = definitionId(input, input.idempotencyKey);
  const definitionRef = organizationRef.collection("serviceDefinitions").doc(serviceDefinitionId);
  const now = DateTime.utc();
  const dates = definition.status === "active" ? occurrenceDates(definition) : [];

  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(
      transaction,
      organizationRef.collection("members").doc(request.auth!.uid),
      "schedules.manage"
    );
    await requireFeatureEnabled(transaction, organizationRef, "calendar");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return existingOperation.get("result") as Record<string, unknown>; }
    await assertClassrooms(transaction, organizationRef, definition.classroomIds);

    const existingDefinition = await transaction.get(definitionRef);
    const generatedInstances = dates.map((date) => instanceForDate(input.organizationId, serviceDefinitionId, definition, date, now));
    const existingInstances = new Map<string, boolean>();
    for (const generated of generatedInstances) {
      const existingInstance = await transaction.get(
        organizationRef.collection("serviceInstances").doc(generated.id)
      );
      existingInstances.set(generated.id, existingInstance.exists);
    }
    const createdAt = existingDefinition.get("createdAt") ?? FieldValue.serverTimestamp();
    transaction.set(definitionRef, {
      ...definition,
      createdAt,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: request.auth!.uid,
      revision: (existingDefinition.get("revision") as number | undefined ?? 0) + 1
    });

    const instanceIds: string[] = [];
    for (const generated of generatedInstances) {
      const instanceRef = organizationRef.collection("serviceInstances").doc(generated.id);
      if (!existingInstances.get(generated.id)) transaction.create(instanceRef, generated.data);
      instanceIds.push(generated.id);
    }

    const result = {
      serviceDefinitionId,
      instanceIds,
      generatedCount: instanceIds.length,
      alreadySaved: false
    };
    transaction.create(operationRef, {
      organizationId: input.organizationId,
      serviceDefinitionId,
      command,
      requestHash: hash,
      actorId: request.auth!.uid,
      result,
      createdAt: FieldValue.serverTimestamp()
    });
    transaction.create(organizationRef.collection("auditLogs").doc(`service-definition-${input.idempotencyKey}`), {
      organizationId: input.organizationId,
      category: "scheduling",
      action: existingDefinition.exists ? "service_definition_updated" : "service_definition_created",
      actorId: request.auth!.uid,
      targetType: "serviceDefinition",
      targetId: serviceDefinitionId,
      instanceIds,
      createdAt: FieldValue.serverTimestamp()
    });
    return result;
  });
});

async function changeServiceInstanceStatus(
  request: CallableRequest<unknown>,
  action: "cancel" | "close"
) {
  requireVerifiedRequest(request);
  const parsed = ServiceInstanceCommandInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Service action details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const serviceRef = organizationRef.collection("serviceInstances").doc(input.serviceInstanceId);
  const operationRef = organizationRef.collection("serviceInstanceOperations").doc(input.idempotencyKey);
  const command = `service_instance_${action}`;
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(
      transaction,
      organizationRef.collection("members").doc(request.auth!.uid),
      "schedules.manage"
    );
    await requireFeatureEnabled(transaction, organizationRef, "calendar");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return existingOperation.get("result") as Record<string, unknown>; }
    const serviceSnapshot = await transaction.get(serviceRef);
    if (!serviceSnapshot.exists) throw new HttpsError("not-found", "The service instance was not found.");
    if (serviceSnapshot.get("status") === "closed" && action === "cancel") {
      throw new HttpsError("failed-precondition", "A closed service cannot be cancelled.");
    }
    if (serviceSnapshot.get("status") === "cancelled") {
      const result = { serviceInstanceId: input.serviceInstanceId, status: "cancelled", alreadyCompleted: true };
      transaction.create(operationRef, { result, command, requestHash: hash, actorId: request.auth!.uid, createdAt: FieldValue.serverTimestamp() });
      return result;
    }
    const [attendance, headcounts, activeEmergencies] = await Promise.all([
      transaction.get(serviceRef.collection("attendance")),
      transaction.get(serviceRef.collection("classroomHeadcounts")),
      transaction.get(organizationRef.collection("emergencies").where("serviceInstanceId", "==", input.serviceInstanceId).where("status", "in", ["active", "reconciliation_pending"]).limit(1))
    ]);
    const active = attendance.docs.some((doc) => activeAttendanceStates.has(doc.get("state")));
    if (active) {
      throw new HttpsError(
        "failed-precondition",
        action === "close"
          ? "Resolve every child still under ministry supervision before closing this service."
          : "A service with children under ministry supervision cannot be cancelled."
      );
    }
    const corrections = await transaction.get(
      serviceRef.collection("attendanceCorrectionRequests").where("status", "==", "pending")
    );
    if (!corrections.empty) throw new HttpsError("failed-precondition", "Resolve pending attendance corrections first.");
    if (headcounts.docs.some((headcount) => headcount.get("status") !== "resolved")) {
      throw new HttpsError("failed-precondition", "Resolve classroom headcount discrepancies before closing this service.");
    }
    if (!activeEmergencies.empty) {
      throw new HttpsError("failed-precondition", "Resolve the active emergency operation before closing this service.");
    }
    const status = action === "cancel" ? "cancelled" : "closed";
    transaction.update(serviceRef, { status, updatedAt: FieldValue.serverTimestamp(), updatedBy: request.auth!.uid });
    const result = { serviceInstanceId: input.serviceInstanceId, status, alreadyCompleted: false };
    transaction.create(operationRef, { result, command, requestHash: hash, actorId: request.auth!.uid, reason: input.reason ?? null, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`service-${action}-${input.idempotencyKey}`), {
      organizationId: input.organizationId,
      category: "scheduling",
      action: `service_${action}`,
      actorId: request.auth!.uid,
      targetType: "serviceInstance",
      targetId: input.serviceInstanceId,
      reason: input.reason ?? null,
      createdAt: FieldValue.serverTimestamp()
    });
    return result;
  });
}

export const cancelServiceInstance = onCall(callableOptions, (request) => changeServiceInstanceStatus(request, "cancel"));
export const closeServiceInstance = onCall(callableOptions, (request) => changeServiceInstanceStatus(request, "close"));
