import {
  FormVersionSchema,
  GetFormsContextInputSchema,
  RevokeFormConsentInputSchema,
  SaveFormVersionInputSchema,
  SubmitFormResponseInputSchema,
  type FormVersion
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp, type DocumentReference, type DocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

function asIso(value: unknown): string | null {
  return value instanceof Timestamp ? value.toDate().toISOString() : value instanceof Date ? value.toISOString() : typeof value === "string" ? value : null;
}

function projectVersion(snapshot: DocumentSnapshot): FormVersion | null {
  const data = snapshot.data();
  if (!data) return null;
  const optional = {
    ...(data.consentCategory !== undefined ? { consentCategory: data.consentCategory } : {}),
    ...(data.expiresAt !== undefined ? { expiresAt: asIso(data.expiresAt) } : {}),
    ...(data.renewalIntervalDays !== undefined ? { renewalIntervalDays: data.renewalIntervalDays } : {})
  };
  const parsed = FormVersionSchema.safeParse({
    ...data,
    formId: String(data.formId ?? snapshot.ref.parent.parent?.id ?? ""),
    versionId: snapshot.id,
    publishedAt: asIso(data.publishedAt),
    ...optional
  });
  return parsed.success ? parsed.data : null;
}

function validateAnswers(version: FormVersion, answers: Record<string, string | boolean | null>): void {
  const known = new Set(version.fields.map((field) => field.id));
  for (const key of Object.keys(answers)) if (!known.has(key)) throw new HttpsError("invalid-argument", "The response contains an unknown field.");
  for (const field of version.fields) {
    const value = answers[field.id];
    if (field.required && (value === null || value === undefined || value === "" || (field.type === "acknowledgment" && value !== true))) {
      throw new HttpsError("invalid-argument", `The required field “${field.label}” is incomplete.`);
    }
    if (value === null || value === undefined) continue;
    if ((field.type === "yes_no" || field.type === "acknowledgment") && typeof value !== "boolean") throw new HttpsError("invalid-argument", "Boolean form answers are invalid.");
    if (field.type !== "yes_no" && field.type !== "acknowledgment" && typeof value !== "string") throw new HttpsError("invalid-argument", "Text form answers are invalid.");
  }
}

function hasActiveConsent(snapshot: DocumentSnapshot): boolean {
  if (!snapshot.exists || String(snapshot.get("consentStatus") ?? "active") !== "active") return false;
  const expiresAt = snapshot.get("consentExpiresAt");
  return !(expiresAt instanceof Timestamp) || expiresAt.toMillis() > Date.now();
}

async function hasActiveChildConsent(transaction: Transaction, organizationRef: DocumentReference, childId: string, uid: string): Promise<boolean> {
  const child = await transaction.get(organizationRef.collection("children").doc(childId));
  const access = await transaction.get(organizationRef.collection("children").doc(childId).collection("access").doc(uid));
  if (!child.exists || child.get("status") !== "active" || !access.exists || access.get("status") !== "active" || access.get("consentAllowed") !== true) return false;
  const now = Timestamp.now();
  const effectiveAt = access.get("effectiveAt");
  const expiresAt = access.get("expiresAt");
  return (!effectiveAt || effectiveAt <= now) && (!expiresAt || expiresAt > now);
}

export const getFormsContext = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = GetFormsContextInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Form context details are invalid.");
  const { organizationId } = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(organizationId);
  const membership = await db.runTransaction(async (transaction) => {
    const member = await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), "forms.respond");
    await requireFeatureEnabled(transaction, organizationRef, "forms");
    return member;
  });
  const administrator = membership.roles.some((role) => role === "organization_owner" || role === "ministry_admin");
  const formSnapshots = await organizationRef.collection("forms").limit(50).get();
  const forms = (await Promise.all(formSnapshots.docs.map(async (form) => {
    const versionId = String(form.get("currentVersionId") ?? "");
    if (!versionId) return null;
    const version = projectVersion(await form.ref.collection("versions").doc(versionId).get());
    if (!version || (!administrator && (version.status !== "published" || version.audience !== "parent"))) return null;
    return { ...version, formId: form.id };
  }))).filter((form): form is FormVersion => form !== null);
  const [householdSnapshots, childSnapshots] = await Promise.all([
    organizationRef.collection("households").limit(100).get(),
    organizationRef.collection("children").limit(100).get()
  ]);
  const responseSnapshots = administrator
    ? await organizationRef.collection("formResponses").limit(100).get()
    : await organizationRef.collection("formResponses").where("respondentUserId", "==", uid).limit(100).get();
  const householdNames = new Map(householdSnapshots.docs.map((household) => [household.id, String(household.get("displayName") ?? household.id)]));
  const childNames = new Map(childSnapshots.docs.map((child) => [child.id, String(child.get("preferredName") ?? child.get("legalName") ?? child.id)]));
  const formTitles = new Map(forms.map((form) => [`${form.formId}:${form.versionId}`, form.title]));
  const responses = responseSnapshots.docs.map((response) => {
    const householdId = (response.get("householdId") as string | null) ?? null;
    const childId = (response.get("childId") as string | null) ?? null;
    const storedConsentStatus = String(response.get("consentStatus") ?? "active");
    const consentExpiresAt = response.get("consentExpiresAt");
    const consentStatus = storedConsentStatus === "revoked"
      ? "revoked"
      : consentExpiresAt instanceof Timestamp && consentExpiresAt.toMillis() <= Date.now()
        ? "expired"
        : "active";
    return {
      id: response.id,
      formId: String(response.get("formId")),
      versionId: String(response.get("versionId")),
      formTitle: formTitles.get(`${response.get("formId")}:${response.get("versionId")}`) ?? "Archived form version",
      householdId,
      childId,
      targetLabel: childId ? childNames.get(childId) ?? childId : householdId ? householdNames.get(householdId) ?? householdId : "Unspecified target",
      respondentUserId: administrator ? String(response.get("respondentUserId") ?? "") : undefined,
      answers: administrator ? (response.get("answers") as Record<string, string | boolean | null> ?? {}) : undefined,
      submittedAt: asIso(response.get("submittedAt")),
      consentStatus,
      consentExpiresAt: asIso(consentExpiresAt),
      revokedAt: asIso(response.get("revokedAt")),
      status: "submitted" as const
    };
  });
  const householdAccess = await Promise.all(householdSnapshots.docs.map(async (household) => ({ household, access: await household.ref.collection("access").doc(uid).get() })));
  const childAccess = await Promise.all(childSnapshots.docs.map(async (child) => ({ child, access: await child.ref.collection("access").doc(uid).get() })));
  return {
    forms,
    responses,
    targets: {
      households: householdAccess.filter(({ access }) => access.exists && access.get("status") === "active" && access.get("recordViewAllowed") === true).map(({ household }) => ({ id: household.id, displayName: String(household.get("displayName") ?? household.id) })),
      children: childAccess.filter(({ access }) => access.exists && access.get("status") === "active" && access.get("consentAllowed") === true).map(({ child }) => ({ id: child.id, preferredName: String(child.get("preferredName") ?? child.get("legalName") ?? child.id) }))
    },
    viewer: { administrator, userId: uid }
  };
});

export const saveFormVersion = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SaveFormVersionInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Form details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const formId = input.formId ?? `form-${input.idempotencyKey.slice(0, 12)}`;
  const formRef = organizationRef.collection("forms").doc(formId);
  const operationRef = organizationRef.collection("formOperations").doc(input.idempotencyKey);
  const command = "save_form_version";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), "forms.manage");
    await requireFeatureEnabled(transaction, organizationRef, "forms");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return existingOperation.get("result") as Record<string, unknown>; }
    const current = await transaction.get(formRef);
    const currentRevision = Number(current.get("revision") ?? 0);
    if (input.expectedRevision !== undefined && input.expectedRevision !== currentRevision) throw new HttpsError("aborted", "The form changed. Reload before saving.");
    const versionId = `v${currentRevision + 1}`;
    const { publish, expiresAt, renewalIntervalDays, consentCategory, ...formFields } = input.form;
    const expiration = expiresAt ? new Date(expiresAt) : null;
    if (publish && expiration && expiration.getTime() <= Date.now()) throw new HttpsError("invalid-argument", "A published form expiration must be in the future.");
    const version = {
      organizationId: input.organizationId,
      formId,
      versionId,
      ...formFields,
      status: publish ? "published" : "draft",
      revision: currentRevision + 1,
      publishedAt: publish ? FieldValue.serverTimestamp() : null,
      ...(consentCategory !== undefined ? { consentCategory } : {}),
      ...(expiresAt !== undefined ? { expiresAt: expiration ? Timestamp.fromDate(expiration) : null } : {}),
      ...(renewalIntervalDays !== undefined ? { renewalIntervalDays } : {})
    };
    const validation = FormVersionSchema.safeParse({ ...version, publishedAt: input.form.publish ? new Date().toISOString() : null, ...(expiresAt !== undefined ? { expiresAt: expiration?.toISOString() ?? null } : {}) });
    if (!validation.success) throw new HttpsError("invalid-argument", "Form version details are invalid.");
    const result = { formId, versionId, status: version.status, revision: currentRevision + 1, alreadySaved: false };
    const now = FieldValue.serverTimestamp();
    transaction.set(formRef, { organizationId: input.organizationId, currentVersionId: versionId, status: version.status, revision: currentRevision + 1, updatedAt: now, updatedBy: uid }, { merge: true });
    transaction.create(formRef.collection("versions").doc(versionId), { ...version, createdAt: now, createdBy: uid });
    transaction.create(operationRef, { organizationId: input.organizationId, actorId: uid, command, requestHash: hash, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`form-version-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "forms", action: "form_version_saved", actorId: uid, targetType: "form_version", targetId: `${formId}/${versionId}`, status: version.status, createdAt: now });
    return result;
  });
});

export const submitFormResponse = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SubmitFormResponseInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Form response details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const responseId = `response-${input.formId}-${input.versionId}-${uid}-${input.childId ?? input.householdId ?? "household"}`;
  const responseRef = organizationRef.collection("formResponses").doc(responseId);
  const operationRef = organizationRef.collection("formOperations").doc(input.idempotencyKey);
  const command = "submit_form_response";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), "forms.respond");
    await requireFeatureEnabled(transaction, organizationRef, "forms");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return existingOperation.get("result") as Record<string, unknown>; }
    const versionSnapshot = await transaction.get(organizationRef.collection("forms").doc(input.formId).collection("versions").doc(input.versionId));
    const version = projectVersion(versionSnapshot);
    if (!version || version.status !== "published" || version.audience !== "parent") throw new HttpsError("failed-precondition", "This form version is not available for responses.");
    if (version.expiresAt && new Date(version.expiresAt).getTime() <= Date.now()) throw new HttpsError("failed-precondition", "This form version has expired and requires renewal.");
    if (version.subject === "child") {
      if (!input.childId || !(await hasActiveChildConsent(transaction, organizationRef, input.childId, uid))) throw new HttpsError("permission-denied", "This account is not authorized to complete this child form.");
    } else if (!input.householdId) {
      throw new HttpsError("invalid-argument", "A household is required for this form.");
    } else {
      const householdAccess = await transaction.get(organizationRef.collection("households").doc(input.householdId).collection("access").doc(uid));
      if (!householdAccess.exists || householdAccess.get("status") !== "active" || householdAccess.get("recordViewAllowed") !== true) throw new HttpsError("permission-denied", "This account is not authorized for that household.");
    }
    validateAnswers(version, input.answers);
    const existingResponse = await transaction.get(responseRef);
    let activeResponse = existingResponse;
    if (!hasActiveConsent(existingResponse)) {
      const historical = await transaction.get(organizationRef.collection("formResponses")
        .where("formId", "==", input.formId)
        .where("versionId", "==", input.versionId)
        .where("respondentUserId", "==", uid)
        .limit(50));
      activeResponse = historical.docs.find((candidate) => candidate.get("childId") === input.childId && candidate.get("householdId") === input.householdId && hasActiveConsent(candidate)) ?? existingResponse;
    }
    if (hasActiveConsent(activeResponse)) return { responseId: activeResponse.id, status: "submitted", alreadySubmitted: true };
    const newResponseId = activeResponse.exists ? `response-${input.idempotencyKey}` : responseId;
    const newResponseRef = organizationRef.collection("formResponses").doc(newResponseId);
    const submittedAt = Timestamp.now();
    const renewalAt = version.renewalIntervalDays ? new Date(submittedAt.toMillis() + version.renewalIntervalDays * 86_400_000) : null;
    const formExpiresAt = version.expiresAt ? new Date(version.expiresAt) : null;
    const consentExpiresAt = renewalAt && formExpiresAt ? new Date(Math.min(renewalAt.getTime(), formExpiresAt.getTime())) : renewalAt ?? formExpiresAt;
    const now = FieldValue.serverTimestamp();
    const result = { responseId: newResponseId, status: "submitted", alreadySubmitted: false };
    transaction.create(newResponseRef, { organizationId: input.organizationId, formId: input.formId, versionId: input.versionId, respondentUserId: uid, householdId: input.householdId, childId: input.childId, answers: input.answers, status: "submitted", consentStatus: "active", consentExpiresAt, submittedAt: now, revision: 1 });
    transaction.create(operationRef, { organizationId: input.organizationId, actorId: uid, command, requestHash: hash, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`form-response-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "forms", action: "form_response_submitted", actorId: uid, targetType: "form_response", targetId: newResponseId, formId: input.formId, versionId: input.versionId, consentCategory: version.consentCategory ?? "general", createdAt: now });
    return result;
  });
});

export const revokeFormConsent = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = RevokeFormConsentInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Consent revocation details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const operationRef = organizationRef.collection("formOperations").doc(input.idempotencyKey);
  const command = "revoke_form_consent";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) {
      assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash });
      return existingOperation.get("result") as Record<string, unknown>;
    }
    const responseRef = organizationRef.collection("formResponses").doc(input.responseId);
    const response = await transaction.get(responseRef);
    if (!response.exists || response.get("status") !== "submitted") throw new HttpsError("not-found", "The form response was not found.");
    const membership = await transaction.get(organizationRef.collection("members").doc(uid));
    const roles = (membership.get("roles") as unknown[]) ?? [];
    const administrator = membership.exists && membership.get("status") === "active" && roles.some((role) => role === "organization_owner" || role === "ministry_admin");
    if (response.get("respondentUserId") !== uid && !administrator) throw new HttpsError("permission-denied", "Only the respondent or an authorized administrator may revoke this consent.");
    const alreadyRevoked = response.get("consentStatus") === "revoked";
    const now = FieldValue.serverTimestamp();
    if (!alreadyRevoked) transaction.update(responseRef, { consentStatus: "revoked", revokedAt: now, revokedBy: uid, revocationReason: input.reason });
    transaction.set(organizationRef.collection("consentRevocations").doc(input.responseId), { organizationId: input.organizationId, responseId: input.responseId, revokedBy: uid, reason: input.reason, revokedAt: now }, { merge: true });
    const result = { responseId: input.responseId, status: "revoked", alreadyRevoked };
    transaction.create(operationRef, { organizationId: input.organizationId, actorId: uid, command, requestHash: hash, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`form-consent-revoke-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "forms", action: "form_consent_revoked", actorId: uid, targetType: "form_response", targetId: input.responseId, createdAt: now });
    return result;
  });
});
