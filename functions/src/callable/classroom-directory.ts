import { GetAuthorizedClassroomsInputSchema } from "@griggs-kids/domain";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

export const getAuthorizedClassrooms = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = GetAuthorizedClassroomsInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Classroom directory details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "classrooms.read");
    await requireFeatureEnabled(transaction, organizationRef, "classrooms");
    const admin = membership.roles.some((role) => role === "organization_owner" || role === "ministry_admin");
    const snapshot = admin
      ? await transaction.get(organizationRef.collection("classrooms"))
      : await transaction.getAll(...membership.assignedClassroomIds.map((id) => organizationRef.collection("classrooms").doc(id)));
    const classrooms = Array.isArray(snapshot) ? snapshot : snapshot.docs;
    return {
      classrooms: classrooms.filter((classroom) => classroom.exists && classroom.get("status") === "active").map((classroom) => ({
        id: classroom.id,
        name: String(classroom.get("name") ?? classroom.id),
        maximumCapacity: typeof classroom.get("maximumCapacity") === "number" ? classroom.get("maximumCapacity") : null,
        minimumAgeMonths: typeof classroom.get("minimumAgeMonths") === "number" ? classroom.get("minimumAgeMonths") : null,
        maximumAgeMonths: typeof classroom.get("maximumAgeMonths") === "number" ? classroom.get("maximumAgeMonths") : null,
        eligibleGrades: Array.isArray(classroom.get("eligibleGrades")) ? classroom.get("eligibleGrades") as string[] : []
      }))
    };
  });
});
