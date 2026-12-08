import { ClassroomSchema, SaveClassroomInputSchema } from "@griggs-kids/domain";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

export const saveClassroom = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SaveClassroomInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Classroom configuration is invalid.", parsed.error.flatten());
  const input = parsed.data;
  const classroom = ClassroomSchema.parse({ organizationId: input.organizationId, ...input.classroom });
  if (classroom.minimumAgeMonths !== null && classroom.maximumAgeMonths !== null && classroom.minimumAgeMonths > classroom.maximumAgeMonths) {
    throw new HttpsError("invalid-argument", "The minimum age cannot exceed the maximum age.");
  }
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const classroomId = input.classroomId ?? `classroom-${input.idempotencyKey.slice(0, 12)}`;
  const classroomRef = organizationRef.collection("classrooms").doc(classroomId);
  const operationRef = organizationRef.collection("classroomOperations").doc(input.idempotencyKey);
  const command = "save_classroom";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "classrooms.manage");
    await requireFeatureEnabled(transaction, organizationRef, "classrooms");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return existingOperation.get("result") as Record<string, unknown>; }
    const existing = await transaction.get(classroomRef);
    const result = { classroomId, alreadySaved: false };
    transaction.set(classroomRef, {
      ...classroom,
      createdAt: existing.get("createdAt") ?? FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: request.auth!.uid,
      revision: (existing.get("revision") as number | undefined ?? 0) + 1
    });
    transaction.create(operationRef, { organizationId: input.organizationId, classroomId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`classroom-${input.idempotencyKey}`), {
      organizationId: input.organizationId,
      category: "classrooms",
      action: existing.exists ? "classroom_updated" : "classroom_created",
      actorId: request.auth!.uid,
      targetType: "classroom",
      targetId: classroomId,
      createdAt: FieldValue.serverTimestamp()
    });
    return result;
  });
});
