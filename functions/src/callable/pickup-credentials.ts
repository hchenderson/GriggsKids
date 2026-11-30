import { createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";

import { hasPermission } from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { z } from "zod";

import { requireActiveMembership, requireVerifiedIdentity } from "../core/authz.js";
import { hashPickupSecret, safeHashEquals } from "../core/pickup-token.js";

const pickupTokenPepper = defineSecret("PICKUP_TOKEN_PEPPER");

const baseOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true",
  secrets: [pickupTokenPepper]
};

const issueSchema = z.object({
  organizationId: z.string().min(1).max(128),
  serviceInstanceId: z.string().min(1).max(128),
  childIds: z
    .array(z.string().min(1).max(128))
    .min(1)
    .max(12)
    .refine((childIds) => new Set(childIds).size === childIds.length, {
      message: "Each child may appear only once."
    })
});

const verifySchema = z.object({
  organizationId: z.string().min(1).max(128),
  serviceInstanceId: z.string().min(1).max(128),
  childId: z.string().min(1).max(128),
  credential: z.string().min(40).max(256),
  idempotencyKey: z.string().uuid()
});

const replaceSchema = z.object({
  organizationId: z.string().min(1).max(128),
  serviceInstanceId: z.string().min(1).max(128),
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
  serviceInstanceId: string;
  credentialId: string;
  idempotencyKey: string;
}): string {
  return createHmac("sha256", getPepper())
    .update(
      [input.uid, input.serviceInstanceId, input.credentialId, input.idempotencyKey].join(":"),
      "utf8"
    )
    .digest("base64url");
}

function shortCodeForSecret(secret: string): string {
  const digest = createHmac("sha256", getPepper()).update(secret, "utf8").digest();
  return (digest.readUInt32BE(0) % 1_000_000).toString().padStart(6, "0");
}

export const issuePickupCredential = onCall(baseOptions, async (request) => {
  requireVerifiedIdentity(request.auth);
  const input = issueSchema.safeParse(request.data);
  if (!input.success) {
    throw new HttpsError("invalid-argument", "Pickup credential request is invalid.");
  }

  const uid = request.auth!.uid;
  const db = getFirestore();
  const orgRef = db.collection("organizations").doc(input.data.organizationId);
  const serviceRef = orgRef.collection("serviceInstances").doc(input.data.serviceInstanceId);
  const credentialId = randomUUID();
  const secret = randomBytes(32).toString("base64url");
  const shortCode = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const credentialRef = serviceRef.collection("pickupCredentials").doc(credentialId);

  await db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(
      transaction,
      orgRef.collection("members").doc(uid),
      "attendance.read"
    );
    const mayIssueForAnyChild = hasPermission(
      membership.roles,
      "attendance.override",
      membership.additionalPermissions
    );

    for (const childId of input.data.childIds) {
      if (!mayIssueForAnyChild) {
        const access = await transaction.get(
          orgRef.collection("children").doc(childId).collection("access").doc(uid)
        );
        const accessExpiresAt = access.get("expiresAt") as Timestamp | null | undefined;
        if (
          !access.exists ||
          access.get("status") !== "active" ||
          access.get("pickupAllowed") !== true ||
          (accessExpiresAt instanceof Timestamp && accessExpiresAt.toMillis() <= Date.now())
        ) {
          throw new HttpsError("permission-denied", "Pickup access is not authorized for every child.");
        }
      }

      const restriction = await transaction.get(
        orgRef.collection("children").doc(childId).collection("private").doc("pickup")
      );
      if (restriction.exists && restriction.get("releaseBlocked") === true) {
        throw new HttpsError("failed-precondition", "Staff review is required before release.");
      }

      const attendance = await transaction.get(serviceRef.collection("attendance").doc(childId));
      if (!attendance.exists || !["checked_in", "present", "pickup_requested"].includes(attendance.get("state"))) {
        throw new HttpsError("failed-precondition", "Every child must have an active attendance record.");
      }
    }

    transaction.create(credentialRef, {
      issuedTo: uid,
      authorizedChildIds: input.data.childIds,
      tokenHash: hashPickupSecret(secret, getPepper()),
      shortCode,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromMillis(Date.now() + 8 * 60 * 60 * 1000),
      revokedAt: null,
      lastVerifiedAt: null
    });
  });

  return {
    credential: `${credentialId}.${secret}`,
    shortCode,
    expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString()
  };
});

export const verifyPickupCredential = onCall(baseOptions, async (request) => {
  requireVerifiedIdentity(request.auth);
  const input = verifySchema.safeParse(request.data);
  if (!input.success) {
    throw new HttpsError("invalid-argument", "Pickup verification request is invalid.");
  }

  const [credentialId, secret, ...extra] = input.data.credential.split(".");
  if (!credentialId || !secret || extra.length > 0) {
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
  const rateWindow = Math.floor(Date.now() / 60_000);
  const rateRef = orgRef.collection("securityRateLimits").doc(`pickup-${uid}-${rateWindow}`);

  const outcome = await db.runTransaction(async (transaction) => {
    await requireActiveMembership(
      transaction,
      orgRef.collection("members").doc(uid),
      "attendance.checkout"
    );

    const previousVerification = await transaction.get(verificationRef);
    if (previousVerification.exists) {
      if (
        previousVerification.get("childId") !== input.data.childId ||
        previousVerification.get("credentialId") !== credentialId ||
        previousVerification.get("verifiedBy") !== uid
      ) {
        throw new HttpsError(
          "already-exists",
          "This idempotency key was already used for a different pickup verification."
        );
      }
      return {
        kind: "verified" as const,
        result: {
          verificationId: verificationRef.id,
          childId: previousVerification.get("childId") as string,
          expiresAt: (previousVerification.get("expiresAt") as Timestamp).toDate().toISOString()
        }
      };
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
      !expiresAt ||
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

    const restrictionSnapshot = await transaction.get(
      orgRef.collection("children").doc(input.data.childId).collection("private").doc("pickup")
    );
    if (restrictionSnapshot.exists && restrictionSnapshot.get("releaseBlocked") === true) {
      throw new HttpsError("failed-precondition", "Staff review is required before release.");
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
      credentialId,
      childId: input.data.childId,
      verifiedBy: uid,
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

export const replacePickupCredential = onCall(baseOptions, async (request) => {
  requireVerifiedIdentity(request.auth);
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
  const secret = deriveReplacementSecret({
    uid,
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
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) {
      if (
        existingOperation.get("oldCredentialId") !== input.data.credentialId ||
        existingOperation.get("actorId") !== uid
      ) {
        throw new HttpsError(
          "already-exists",
          "This idempotency key was already used for a different credential operation."
        );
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
    if (!expiresAt || expiresAt.toMillis() <= Date.now() || !authorizedChildIds?.length) {
      throw new HttpsError("failed-precondition", "The pickup credential is expired or invalid.");
    }

    for (const childId of authorizedChildIds) {
      if (!mayReplaceAnyCredential) {
        const access = await transaction.get(
          orgRef.collection("children").doc(childId).collection("access").doc(uid)
        );
        const accessExpiresAt = access.get("expiresAt") as Timestamp | null | undefined;
        if (
          !access.exists ||
          access.get("status") !== "active" ||
          access.get("pickupAllowed") !== true ||
          (accessExpiresAt instanceof Timestamp && accessExpiresAt.toMillis() <= Date.now())
        ) {
          throw new HttpsError("permission-denied", "Pickup authorization has changed.");
        }
      }
      const restriction = await transaction.get(
        orgRef.collection("children").doc(childId).collection("private").doc("pickup")
      );
      if (restriction.exists && restriction.get("releaseBlocked") === true) {
        throw new HttpsError("failed-precondition", "Staff review is required before release.");
      }
    }

    const now = FieldValue.serverTimestamp();
    transaction.update(oldCredentialRef, {
      revokedAt: now,
      revokedBy: uid,
      revocationReason: "replaced_lost_credential",
      replacementCredentialId: newCredentialId
    });
    transaction.create(newCredentialRef, {
      issuedTo: uid,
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
