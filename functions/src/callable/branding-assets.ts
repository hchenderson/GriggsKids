import { BrandingSchema, UploadBrandingAssetInputSchema } from "@griggs-kids/domain";
import { FieldValue, getFirestore, type DocumentReference, type DocumentSnapshot } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import sharp, { type Metadata } from "sharp";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = { enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true", consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true" };
const adminRoles = new Set(["organization_owner", "ministry_admin"]);

function operationResult(snapshot: DocumentSnapshot): Record<string, unknown> { return snapshot.get("result") as Record<string, unknown>; }
function orgRef(id: string): DocumentReference { return getFirestore().collection("organizations").doc(id); }

export const uploadBrandingAsset = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = UploadBrandingAssetInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Branding asset details are invalid.");
  const input = parsed.data; const uid = request.auth!.uid; const organizationRef = orgRef(input.organizationId); const db = getFirestore(); const operationRef = organizationRef.collection("organizationOperations").doc(input.idempotencyKey); const command = "upload_branding_asset"; const hash = requestHash(uid, command, input);
  const existing = await db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), "organization.settings.manage");
    if (!membership.roles.some((role) => adminRoles.has(role))) throw new HttpsError("permission-denied", "Only organization administrators may manage branding assets.");
    await requireFeatureEnabled(transaction, organizationRef, "branding");
    return transaction.get(operationRef);
  });
  if (existing.exists) { assertIdempotentReplay(existing, { actorId: uid, command, requestHash: hash }); return operationResult(existing); }
  const raw = Buffer.from(input.dataBase64.includes(",") ? input.dataBase64.slice(input.dataBase64.indexOf(",") + 1) : input.dataBase64, "base64");
  if (raw.length === 0 || raw.length > 3 * 1024 * 1024) throw new HttpsError("invalid-argument", "Branding assets must be no larger than 3 MB.");
  let processed: Buffer; let metadata: Metadata;
  try {
    const source = sharp(raw, { failOn: "error" }); metadata = await source.metadata();
    if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format) || !metadata.width || !metadata.height || metadata.width > 3000 || metadata.height > 3000) throw new Error("unsupported_image");
    const maxWidth = input.variant === "icon" ? 512 : 2400;
    processed = await sharp(raw).rotate().resize({ width: maxWidth, height: 2400, fit: "inside", withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
  } catch { throw new HttpsError("invalid-argument", "The branding asset is not a supported image or exceeds the safe dimensions."); }
  const storagePath = `organizations/${input.organizationId}/branding/${input.variant}/${input.idempotencyKey}.webp`;
  const bucket = getStorage().bucket();
  await bucket.file(storagePath).save(processed, { contentType: "image/webp", metadata: { cacheControl: "private, max-age=300", metadata: { organizationId: input.organizationId, variant: input.variant, sourceFileName: input.fileName, metadataRemoved: "true" } } });
  try {
    return await db.runTransaction(async (transaction) => {
      const [organization, currentOperation] = await Promise.all([transaction.get(organizationRef), transaction.get(operationRef)]);
      if (currentOperation.exists) { assertIdempotentReplay(currentOperation, { actorId: uid, command, requestHash: hash }); return operationResult(currentOperation); }
      if (!organization.exists || organization.get("status") !== "active") throw new HttpsError("failed-precondition", "This organization is not active.");
      const rawBranding = (organization.get("branding") as Record<string, unknown> | undefined) ?? {};
      const currentBranding = BrandingSchema.parse({ displayName: String(rawBranding.displayName ?? organization.get("name") ?? "Griggs Kids"), shortName: String(rawBranding.shortName ?? "GK"), primaryColor: String(rawBranding.primaryColor ?? "#167F83"), accentColor: String(rawBranding.accentColor ?? "#E36548"), surfaceColor: String(rawBranding.surfaceColor ?? "#F4F7F9"), logoPath: typeof rawBranding.logoPath === "string" ? rawBranding.logoPath : null, assets: { primary: null, horizontal: null, vertical: null, icon: null, ...((rawBranding.assets as Record<string, unknown> | undefined) ?? {}) } });
      const assets = { ...currentBranding.assets, [input.variant]: storagePath };
      const nextBranding = BrandingSchema.parse({ ...currentBranding, logoPath: storagePath, assets });
      const result = { organizationId: input.organizationId, variant: input.variant, storagePath, status: "processed", metadataRemoved: true };
      const now = FieldValue.serverTimestamp();
      transaction.update(organizationRef, { branding: nextBranding, updatedAt: now, updatedBy: uid });
      transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
      transaction.create(organizationRef.collection("auditLogs").doc(`branding-asset-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "organization", action: "branding_asset_uploaded", actorId: uid, targetType: "branding_asset", targetId: input.variant, createdAt: now });
      return result;
    });
  } catch (error) {
    await bucket.file(storagePath).delete().catch(() => undefined);
    throw error;
  }
});
