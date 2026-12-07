import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { z } from "zod";

import { requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";

const registrationSchema = z.object({
  organizationId: z.string().min(1).max(128),
  guardian: z.object({
    legalName: z.string().trim().min(2).max(120),
    preferredName: z.string().trim().min(1).max(80),
    phone: z.string().trim().min(7).max(30)
  }),
  householdRequest: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("new") }),
    z.object({ kind: z.literal("existing"), householdReference: z.string().trim().min(3).max(160) })
  ]),
  children: z
    .array(
      z.object({
        legalName: z.string().trim().min(2).max(120),
        preferredName: z.string().trim().min(1).max(80),
        dateOfBirth: z.string().date(),
        grade: z.string().trim().max(30).nullable()
      })
    )
    .min(1)
    .max(12),
  attestations: z.object({
    informationAccurate: z.literal(true),
    policyAcknowledged: z.literal(true)
  })
});

export const submitParentRegistration = onCall(
  {
    enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
    consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
  },
  async (request) => {
    requireVerifiedRequest(request);
    const input = registrationSchema.safeParse(request.data);
    if (!input.success) {
      throw new HttpsError("invalid-argument", "Registration details are incomplete.");
    }

    const uid = request.auth!.uid;
    const db = getFirestore();
    const orgRef = db.collection("organizations").doc(input.data.organizationId);
    const requestRef = orgRef.collection("registrationRequests").doc(uid);

    await db.runTransaction(async (transaction) => {
      const organization = await transaction.get(orgRef);
      if (!organization.exists || organization.get("status") !== "active") {
        throw new HttpsError("not-found", "This organization is not accepting registrations.");
      }
      await requireFeatureEnabled(transaction, orgRef, "families");

      const existingMembership = await transaction.get(orgRef.collection("members").doc(uid));
      if (existingMembership.exists && existingMembership.get("status") === "active") {
        throw new HttpsError("already-exists", "Your account is already linked to this organization.");
      }

      const existingRequest = await transaction.get(requestRef);
      if (existingRequest.exists && ["submitted", "under_review"].includes(existingRequest.get("status"))) {
        throw new HttpsError("already-exists", "A registration request is already under review.");
      }

      transaction.set(requestRef, {
        userId: uid,
        email: request.auth!.token.email,
        guardian: input.data.guardian,
        // A free-form reference is intentionally stored for staff reconciliation.
        // Household search results are never returned to the applicant.
        householdRequest: input.data.householdRequest,
        proposedChildren: input.data.children,
        attestations: input.data.attestations,
        status: "submitted",
        submittedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        decision: null
      });
    });

    return { status: "submitted" as const };
  }
);
