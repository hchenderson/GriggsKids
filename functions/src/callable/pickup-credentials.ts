import { createHmac } from "node:crypto";

import { DocumentIdSchema, hasPermission } from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { z } from "zod";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { requireCaregiverScope } from "../core/current-access.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";
import { pickupRuntimeServiceAccount } from "../core/runtime.js";
import { hashPickupSecret, safeHashEquals } from "../core/pickup-token.js";
import { isCurrentPickupGrant, requireCurrentPickupCredential, requireOpenPickupService, requirePickupGuardian, requirePickupRoom } from "../core/pickup-authorization.js";

const pickupTokenPepper = defineSecret("PICKUP_TOKEN_PEPPER");

const baseOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

const credentialOptions = {
  ...baseOptions,
  serviceAccount: pickupRuntimeServiceAccount,
  secrets: [pickupTokenPepper]
};

const issueSchema = z.object({
  organizationId: DocumentIdSchema,
  serviceInstanceId: DocumentIdSchema,
  idempotencyKey: z.string().uuid(),
  childIds: z
    .array(DocumentIdSchema)
    .min(1)
    .max(12)
    .refine((childIds) => new Set(childIds).size === childIds.length, {
      message: "Each child may appear only once."
    })
});

const contextSchema = z.object({
  organizationId: DocumentIdSchema,
  serviceInstanceId: DocumentIdSchema
});

const verifySchema = z.object({
  organizationId: DocumentIdSchema,
  serviceInstanceId: DocumentIdSchema,
  childId: DocumentIdSchema,
  credential: z.string().regex(/^[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/),
  idempotencyKey: z.string().uuid()
});

const replaceSchema = z.object({
  organizationId: DocumentIdSchema,
  serviceInstanceId: DocumentIdSchema,
  credentialId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
  reason: z.string().trim().min(3).max(500)
});

function getPepper(): string {
  if (process.env.FUNCTIONS_EMULATOR === "true") {
    return process.env.PICKUP_TOKEN_PEPPER ?? "emulator-only-pickup-pepper";
  }
  return pickupTokenPepper.value();
}

function deriveReplacementSecret(input: {
  uid: string;
  organizationId: string;
  serviceInstanceId: string;
  credentialId: string;
  idempotencyKey: string;
}): string {
  return createHmac("sha256", getPepper())
    .update(
      JSON.stringify(["replace-v2", input.organizationId, input.uid, input.serviceInstanceId, input.credentialId, input.idempotencyKey]),
      "utf8"
    )
    .digest("base64url");
}

function deriveIssueSecret(input: {
  uid: string;
  organizationId: string;
  serviceInstanceId: string;
  childIds: string[];
  idempotencyKey: string;
}): string {
  return createHmac("sha256", getPepper())
    .update(
      JSON.stringify([
        "issue-v2",
        input.organizationId,
        input.uid,
        input.serviceInstanceId,
        [...input.childIds].sort(),
        input.idempotencyKey
      ]),
      "utf8"
    )
    .digest("base64url");
}

function shortCodeForSecret(secret: string): string {
  const digest = createHmac("sha256", getPepper()).update(secret, "utf8").digest();
  return (digest.readUInt32BE(0) % 1_000_000).toString().padStart(6, "0");
}

export const issuePickupCredential = onCall(credentialOptions, async (request) => {
  requireVerifiedRequest(request);
  const input = issueSchema.safeParse(request.data);
  if (!input.success) {
    throw new HttpsError("invalid-argument", "Pickup credential request is invalid.");
  }

  const uid = request.auth!.uid;
  const db = getFirestore();
  const orgRef = db.collection("organizations").doc(input.data.organizationId);
  const serviceRef = orgRef.collection("serviceInstances").doc(input.data.serviceInstanceId);
  const credentialId = input.data.idempotencyKey;
  const secret = deriveIssueSecret({
    uid,
    organizationId: input.data.organizationId,
    serviceInstanceId: input.data.serviceInstanceId,
    childIds: input.data.childIds,
    idempotencyKey: input.data.idempotencyKey
  });
  const shortCode = shortCodeForSecret(secret);
  const credentialRef = serviceRef.collection("pickupCredentials").doc(credentialId);
  const operationRef = serviceRef
    .collection("pickupCredentialOperations")
    .doc(input.data.idempotencyKey);
  const command = "issue_pickup_credential";
  const operationHash = requestHash(uid, command, input.data);
  const requestedExpiresAt = Timestamp.fromMillis(Date.now() + 8 * 60 * 60 * 1000);

  const result = await db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(
      transaction,
      orgRef.collection("members").doc(uid),
      "attendance.read"
    );
    await requireFeatureEnabled(transaction, orgRef, "check_in");
    await requireOpenPickupService(transaction, serviceRef);

    const previousOperation = await transaction.get(operationRef);
    if (previousOperation.exists) {
      assertIdempotentReplay(previousOperation, { actorId: uid, command, requestHash: operationHash });
      const previousChildIds = previousOperation.get("authorizedChildIds") as string[] | undefined;
      if (previousOperation.get("action") !== "issue" || JSON.stringify(previousChildIds) !== JSON.stringify(input.data.childIds)) {
        throw new HttpsError(
          "already-exists",
          "This idempotency key was already used for a different credential operation."
        );
      }
      const credential = await transaction.get(credentialRef);
      for (const childId of input.data.childIds) {
        await requireCurrentPickupCredential(transaction, orgRef, credential, childId, Date.now());
      }
      return {
        expiresAt: previousOperation.get("expiresAt") as Timestamp,
        authorizedChildIds: previousChildIds
      };
    }

    const existingCredential = await transaction.get(credentialRef);
    if (existingCredential.exists) {
      throw new HttpsError(
        "already-exists",
        "This idempotency key is already associated with a credential."
      );
    }

    // A fixed per-guardian document serializes even initially empty overlap queries.
    const ownerRef = serviceRef.collection("pickupCredentialOwners").doc(uid);
    await transaction.get(ownerRef);

    const activeCredentials = await transaction.get(
      serviceRef.collection("pickupCredentials").where("issuedTo", "==", uid).where("revokedAt", "==", null)
    );
    const requestedChildren = new Set(input.data.childIds);
    const hasOverlap = activeCredentials.docs.some((snapshot) => {
      const expiresAt = snapshot.get("expiresAt") as Timestamp | undefined;
      const childIds = snapshot.get("authorizedChildIds") as string[] | undefined;
      return (
        expiresAt instanceof Timestamp &&
        expiresAt.toMillis() > Date.now() &&
        childIds?.some((childId) => requestedChildren.has(childId))
      );
    });
    if (hasOverlap) {
      throw new HttpsError(
        "failed-precondition",
        "An active pickup pass already covers one or more selected children. Replace that pass if it is lost."
      );
    }

    const grantVersions: Record<string, number> = {};
    for (const childId of input.data.childIds) {
      const authority = await requirePickupGuardian(transaction, orgRef, childId, uid, Date.now(), serviceRef.id);
      Object.defineProperty(grantVersions, childId, { value: authority.grantVersion, enumerable: true });

      const attendance = await transaction.get(serviceRef.collection("attendance").doc(childId));
      if (!attendance.exists || !["checked_in", "present", "pickup_requested"].includes(attendance.get("state"))) {
        throw new HttpsError("failed-precondition", "Every child must have an active attendance record.");
      }
    }

    transaction.set(ownerRef, { updatedAt: FieldValue.serverTimestamp() });
    transaction.create(credentialRef, {
      issuedTo: uid,
      membershipVersion: membership.permissionVersion,
      grantVersions,
      authorizedChildIds: input.data.childIds,
      tokenHash: hashPickupSecret(secret, getPepper()),
      shortCode,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: requestedExpiresAt,
      revokedAt: null,
      lastVerifiedAt: null
    });
    transaction.create(operationRef, {
      command,
      requestHash: operationHash,
      action: "issue",
      actorId: uid,
      credentialId,
      authorizedChildIds: input.data.childIds,
      expiresAt: requestedExpiresAt,
      createdAt: FieldValue.serverTimestamp()
    });
    transaction.create(
      orgRef.collection("auditLogs").doc(`pickup-issue-${input.data.idempotencyKey}`),
      {
        organizationId: input.data.organizationId,
        category: "pickup",
        action: "credential_issued",
        actorId: uid,
        targetType: "pickup_credential",
        targetId: credentialId,
        childCount: input.data.childIds.length,
        createdAt: FieldValue.serverTimestamp()
      }
    );
    return { expiresAt: requestedExpiresAt, authorizedChildIds: input.data.childIds };
  });

  return {
    credential: `${credentialId}.${secret}`,
    shortCode,
    expiresAt: result.expiresAt.toDate().toISOString(),
    authorizedChildIds: result.authorizedChildIds
  };
});

export const getPickupContext = onCall(baseOptions, async (request) => {
  requireVerifiedRequest(request);
  const input = contextSchema.safeParse(request.data);
  if (!input.success) {
    throw new HttpsError("invalid-argument", "Pickup context request is invalid.");
  }

  const uid = request.auth!.uid;
  const db = getFirestore();
  const orgRef = db.collection("organizations").doc(input.data.organizationId);
  const serviceRef = orgRef.collection("serviceInstances").doc(input.data.serviceInstanceId);
  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(
      transaction,
      orgRef.collection("members").doc(uid),
      "attendance.read"
    );
    await requireFeatureEnabled(transaction, orgRef, "check_in");
    const serviceSnapshot = await transaction.get(serviceRef);
    if (!serviceSnapshot.exists || serviceSnapshot.get("status") === "cancelled") {
      throw new HttpsError("failed-precondition", "The selected service is unavailable.");
    }

    const accessSnapshot = await transaction.get(db
      .collectionGroup("access")
      .where("organizationId", "==", input.data.organizationId)
      .where("userId", "==", uid)
      .where("status", "==", "active")
      .where("pickupAllowed", "==", true)
      .limit(50));
    const now = Date.now();
    const candidateAccessRecords = accessSnapshot.docs.filter((snapshot) => {
      const segments = snapshot.ref.path.split("/");
      return (
        segments.length === 6 &&
        segments[0] === "organizations" &&
        segments[1] === input.data.organizationId &&
        segments[2] === "children" &&
        segments[4] === "access" &&
        segments[5] === uid &&
        isCurrentPickupGrant(snapshot, now)
      );
    });
    const accessRecords: typeof candidateAccessRecords = [];
    for (const snapshot of candidateAccessRecords) {
      const childId = snapshot.ref.parent.parent!.id;
      try {
        await requireCaregiverScope(transaction, orgRef, snapshot, childId, uid, serviceRef.id, now);
        accessRecords.push(snapshot);
      } catch (error) {
        if (!(error instanceof HttpsError) || error.code !== "permission-denied") throw error;
        // A temporary caregiver may be valid for another service only. Do not
        // expose that child in a service-scoped pickup projection.
      }
    }
    const childIds = [...new Set(accessRecords.map((snapshot) => snapshot.ref.parent.parent!.id))];
    const [childSnapshots, attendanceSnapshots, credentialSnapshots, restrictions] = await Promise.all([
      Promise.all(childIds.map((childId) => transaction.get(orgRef.collection("children").doc(childId)))),
      Promise.all(childIds.map((childId) => transaction.get(serviceRef.collection("attendance").doc(childId)))),
      transaction.get(serviceRef.collection("pickupCredentials").where("issuedTo", "==", uid).where("revokedAt", "==", null)),
      Promise.all(childIds.map((childId) => transaction.get(orgRef.collection("children").doc(childId).collection("private").doc("pickup"))))
    ]);
    const attendanceByChild = new Map(
      attendanceSnapshots.filter((snapshot) => snapshot.exists).map((snapshot) => [snapshot.id, snapshot])
    );
    const blockedChildIds = new Set(restrictions.filter((snapshot) => snapshot.get("releaseBlocked") === true).map((snapshot) => snapshot.ref.parent.parent!.id));
    const children = childSnapshots
      .filter((snapshot) => snapshot.exists && snapshot.get("status") === "active" && !blockedChildIds.has(snapshot.id))
      .map((snapshot) => ({
        id: snapshot.id,
        preferredName: String(snapshot.get("preferredName") ?? "Child"),
        classroomId:
          attendanceByChild.get(snapshot.id)?.get("classroomId") ??
          (typeof snapshot.get("activeClassroomId") === "string"
            ? snapshot.get("activeClassroomId")
            : null),
        attendanceState: attendanceByChild.get(snapshot.id)?.get("state") ?? null
      }));
    const authorizedChildIdSet = new Set(children.map((child) => child.id));
    const activeCredentials = credentialSnapshots.docs
      .filter((snapshot) => {
        const expiresAt = snapshot.get("expiresAt") as Timestamp | undefined;
        const authorizedChildIds = snapshot.get("authorizedChildIds") as string[] | undefined;
        return (
          expiresAt instanceof Timestamp &&
          expiresAt.toMillis() > now &&
          Array.isArray(authorizedChildIds) &&
          authorizedChildIds.length > 0 &&
          authorizedChildIds.every((childId) => authorizedChildIdSet.has(childId))
        );
      })
      .map((snapshot) => ({
        credentialId: snapshot.id,
        requiresReplacement: snapshot.get("membershipVersion") !== membership.permissionVersion ||
          (snapshot.get("authorizedChildIds") as string[]).some((childId) =>
            (snapshot.get("grantVersions") as Record<string, number> | undefined)?.[childId] !==
              accessRecords.find((record) => record.ref.parent.parent!.id === childId)?.get("permissionVersion")),
        authorizedChildIds: (snapshot.get("authorizedChildIds") as string[] | undefined) ?? [],
        shortCode: String(snapshot.get("shortCode") ?? ""),
        expiresAt: (snapshot.get("expiresAt") as Timestamp).toDate().toISOString(),
        lastVerifiedAt:
          (snapshot.get("lastVerifiedAt") as Timestamp | null | undefined)?.toDate().toISOString() ?? null
      }));

    return {
      service: {
        id: serviceSnapshot.id,
        name: String(serviceSnapshot.get("name") ?? serviceSnapshot.id),
        status: String(serviceSnapshot.get("status") ?? "unknown")
      },
      children,
      activeCredentials
    };
  });
});

export const verifyPickupCredential = onCall(credentialOptions, async (request) => {
  requireVerifiedRequest(request);
  const input = verifySchema.safeParse(request.data);
  if (!input.success) {
    throw new HttpsError("invalid-argument", "Pickup verification request is invalid.");
  }

  const [credentialId, secret, ...extra] = input.data.credential.split(".");
  if (!credentialId || !z.string().uuid().safeParse(credentialId).success || !secret || extra.length > 0) {
    throw new HttpsError("invalid-argument", "Pickup credential format is invalid.");
  }

  const uid = request.auth!.uid;
  const db = getFirestore();
  const orgRef = db.collection("organizations").doc(input.data.organizationId);
  const serviceRef = orgRef.collection("serviceInstances").doc(input.data.serviceInstanceId);
  const credentialRef = serviceRef.collection("pickupCredentials").doc(credentialId);
  const verificationRef = serviceRef
    .collection("pickupVerifications")
    .doc(input.data.idempotencyKey);
  const command = "verify_pickup_credential";
  const operationHash = requestHash(uid, command, input.data);
  const rateWindow = Math.floor(Date.now() / 60_000);
  const rateRef = orgRef.collection("securityRateLimits").doc(`pickup-${uid}-${rateWindow}`);

  const outcome = await db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(
      transaction,
      orgRef.collection("members").doc(uid),
      "attendance.checkout"
    );
    await requireFeatureEnabled(transaction, orgRef, "check_in");

    const previousVerification = await transaction.get(verificationRef);
    if (previousVerification.exists) {
      if (
        previousVerification.get("childId") !== input.data.childId ||
        previousVerification.get("credentialId") !== credentialId ||
        previousVerification.get("verifiedBy") !== uid ||
        previousVerification.get("actorId") !== uid
      ) {
        throw new HttpsError(
          "already-exists",
          "This idempotency key was already used for a different pickup verification."
        );
      }
    }

    const rateSnapshot = await transaction.get(rateRef);
    const attempts = rateSnapshot.exists ? Number(rateSnapshot.get("attempts")) : 0;
    if (attempts >= 20) {
      throw new HttpsError("resource-exhausted", "Too many pickup verification attempts.");
    }
    const credentialSnapshot = await transaction.get(credentialRef);
    const expiresAt = credentialSnapshot.get("expiresAt") as Timestamp | undefined;
    const authorizedChildIds = credentialSnapshot.get("authorizedChildIds") as string[] | undefined;
    const storedHash = credentialSnapshot.get("tokenHash") as string | undefined;
    const candidateHash = hashPickupSecret(secret, getPepper());
    if (
      !credentialSnapshot.exists ||
      !storedHash ||
      !safeHashEquals(candidateHash, storedHash) ||
      credentialSnapshot.get("revokedAt") !== null ||
      !(expiresAt instanceof Timestamp) ||
      expiresAt.toMillis() <= Date.now() ||
      !authorizedChildIds?.includes(input.data.childId)
    ) {
      transaction.set(
        rateRef,
        {
          attempts: attempts + 1,
          expiresAt: Timestamp.fromMillis(Date.now() + 2 * 60_000)
        },
        { merge: true }
      );
      return { kind: "invalid" as const };
    }

    await requireOpenPickupService(transaction, serviceRef);
    const attendance = await transaction.get(serviceRef.collection("attendance").doc(input.data.childId));
    requirePickupRoom(membership, attendance.get("classroomId"));
    if (!attendance.exists || !["present", "pickup_requested"].includes(attendance.get("state"))) {
      throw new HttpsError("failed-precondition", "The child is not physically present for release.");
    }
    await requireCurrentPickupCredential(transaction, orgRef, credentialSnapshot, input.data.childId, Date.now());

    if (previousVerification.exists) {
      assertIdempotentReplay(previousVerification, { actorId: uid, command, requestHash: operationHash });
      const previousExpiry: unknown = previousVerification.get("expiresAt");
      if (previousVerification.get("consumedAt") !== null || !(previousExpiry instanceof Timestamp) ||
        previousExpiry.toMillis() <= Date.now() ||
        previousVerification.get("staffPermissionVersion") !== membership.permissionVersion ||
        previousVerification.get("attendanceRevision") !== attendance.get("revision")) {
        throw new HttpsError("failed-precondition", "Pickup verification is stale. Scan again.");
      }
      return {
        kind: "verified" as const,
        result: { verificationId: verificationRef.id, childId: input.data.childId, expiresAt: previousExpiry.toDate().toISOString() }
      };
    }

    const verificationExpiresAt = Timestamp.fromMillis(Date.now() + 2 * 60_000);
    transaction.set(
      rateRef,
      {
        attempts: attempts + 1,
        expiresAt: Timestamp.fromMillis(Date.now() + 2 * 60_000)
      },
      { merge: true }
    );
    transaction.create(verificationRef, {
      command,
      requestHash: operationHash,
      actorId: uid,
      credentialId,
      childId: input.data.childId,
      verifiedBy: uid,
      staffPermissionVersion: membership.permissionVersion,
      attendanceRevision: attendance.get("revision"),
      verifiedAt: FieldValue.serverTimestamp(),
      expiresAt: verificationExpiresAt,
      consumedAt: null,
      consumedBy: null
    });
    transaction.update(credentialRef, { lastVerifiedAt: FieldValue.serverTimestamp() });
    transaction.create(orgRef.collection("auditLogs").doc(`pickup-${input.data.idempotencyKey}`), {
      category: "pickup",
      action: "credential_verified",
      actorId: uid,
      targetType: "child",
      targetId: input.data.childId,
      credentialId,
      createdAt: FieldValue.serverTimestamp()
    });

    return {
      kind: "verified" as const,
      result: {
        verificationId: verificationRef.id,
        childId: input.data.childId,
        expiresAt: verificationExpiresAt.toDate().toISOString()
      }
    };
  });

  if (outcome.kind === "invalid") {
    throw new HttpsError("permission-denied", "Pickup credential is invalid or expired.");
  }
  return outcome.result;
});

export const replacePickupCredential = onCall(credentialOptions, async (request) => {
  requireVerifiedRequest(request);
  const input = replaceSchema.safeParse(request.data);
  if (!input.success) {
    throw new HttpsError("invalid-argument", "Pickup replacement request is invalid.");
  }

  const uid = request.auth!.uid;
  const db = getFirestore();
  const orgRef = db.collection("organizations").doc(input.data.organizationId);
  const serviceRef = orgRef.collection("serviceInstances").doc(input.data.serviceInstanceId);
  const oldCredentialRef = serviceRef.collection("pickupCredentials").doc(input.data.credentialId);
  const newCredentialId = input.data.idempotencyKey;
  const newCredentialRef = serviceRef.collection("pickupCredentials").doc(newCredentialId);
  const operationRef = serviceRef
    .collection("pickupCredentialOperations")
    .doc(input.data.idempotencyKey);
  const command = "replace_pickup_credential";
  const operationHash = requestHash(uid, command, input.data);
  const secret = deriveReplacementSecret({
    uid,
    organizationId: input.data.organizationId,
    serviceInstanceId: input.data.serviceInstanceId,
    credentialId: input.data.credentialId,
    idempotencyKey: input.data.idempotencyKey
  });
  const shortCode = shortCodeForSecret(secret);

  const result = await db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(
      transaction,
      orgRef.collection("members").doc(uid),
      "attendance.read"
    );
    await requireFeatureEnabled(transaction, orgRef, "check_in");
    await requireOpenPickupService(transaction, serviceRef);
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) {
      assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: operationHash });
      if (
        existingOperation.get("action") !== "replace" ||
        existingOperation.get("oldCredentialId") !== input.data.credentialId ||
        existingOperation.get("reason") !== input.data.reason
      ) {
        throw new HttpsError(
          "already-exists",
          "This idempotency key was already used for a different credential operation."
        );
      }
      const currentCredential = await transaction.get(newCredentialRef);
      if (currentCredential.get("issuedTo") !== uid && !hasPermission(
        membership.roles, "attendance.override", membership.additionalPermissions
      )) {
        throw new HttpsError("permission-denied", "You can no longer replace this pickup credential.");
      }
      for (const childId of existingOperation.get("authorizedChildIds") as string[]) {
        await requireCurrentPickupCredential(transaction, orgRef, currentCredential, childId, Date.now());
      }
      return {
        expiresAt: existingOperation.get("expiresAt") as Timestamp,
        authorizedChildIds: existingOperation.get("authorizedChildIds") as string[]
      };
    }

    const oldCredential = await transaction.get(oldCredentialRef);
    if (!oldCredential.exists) {
      throw new HttpsError("not-found", "The pickup credential was not found.");
    }

    const mayReplaceAnyCredential = hasPermission(
      membership.roles,
      "attendance.override",
      membership.additionalPermissions
    );
    if (!mayReplaceAnyCredential && oldCredential.get("issuedTo") !== uid) {
      throw new HttpsError("permission-denied", "You cannot replace this pickup credential.");
    }
    if (oldCredential.get("revokedAt") !== null) {
      throw new HttpsError("failed-precondition", "The pickup credential is already revoked.");
    }

    const expiresAt = oldCredential.get("expiresAt") as Timestamp | undefined;
    const authorizedChildIds = oldCredential.get("authorizedChildIds") as string[] | undefined;
    if (!(expiresAt instanceof Timestamp) || expiresAt.toMillis() <= Date.now() || !authorizedChildIds?.length) {
      throw new HttpsError("failed-precondition", "The pickup credential is expired or invalid.");
    }

    const guardianId = oldCredential.get("issuedTo") as string;
    const guardianMembership = await requireActiveMembership(transaction, orgRef.collection("members").doc(guardianId), "attendance.read");
    const grantVersions: Record<string, number> = {};
    for (const childId of authorizedChildIds) {
      const authority = await requirePickupGuardian(transaction, orgRef, childId, guardianId, Date.now(), serviceRef.id);
      Object.defineProperty(grantVersions, childId, { value: authority.grantVersion, enumerable: true });
    }

    const now = FieldValue.serverTimestamp();
    transaction.update(oldCredentialRef, {
      revokedAt: now,
      revokedBy: uid,
      revocationReason: "replaced_lost_credential",
      replacementCredentialId: newCredentialId
    });
    transaction.create(newCredentialRef, {
      issuedTo: guardianId,
      membershipVersion: guardianMembership.permissionVersion,
      grantVersions,
      authorizedChildIds,
      tokenHash: hashPickupSecret(secret, getPepper()),
      shortCode,
      createdAt: now,
      expiresAt,
      revokedAt: null,
      lastVerifiedAt: null,
      replacesCredentialId: input.data.credentialId
    });
    transaction.create(operationRef, {
      command,
      requestHash: operationHash,
      action: "replace",
      actorId: uid,
      oldCredentialId: input.data.credentialId,
      newCredentialId,
      authorizedChildIds,
      expiresAt,
      reason: input.data.reason,
      createdAt: now
    });
    transaction.create(
      orgRef.collection("auditLogs").doc(`pickup-replacement-${input.data.idempotencyKey}`),
      {
        organizationId: input.data.organizationId,
        category: "pickup",
        action: "credential_replaced",
        actorId: uid,
        targetType: "pickup_credential",
        targetId: input.data.credentialId,
        replacementCredentialId: newCredentialId,
        childCount: authorizedChildIds.length,
        reason: input.data.reason,
        createdAt: now
      }
    );

    return { expiresAt, authorizedChildIds };
  });

  return {
    credential: `${newCredentialId}.${secret}`,
    shortCode,
    expiresAt: result.expiresAt.toDate().toISOString(),
    authorizedChildIds: result.authorizedChildIds
  };
});
