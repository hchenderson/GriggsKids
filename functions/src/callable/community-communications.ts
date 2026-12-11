import {
  AddCommunityCommentInputSchema,
  CommunityPollSchema,
  CommunityResourceSchema,
  CommunityPostSchema,
  CreateCommunityPostInputSchema,
  GetCommunityFeedInputSchema,
  GetCommunityResourcesInputSchema,
  NotificationPreferencesSchema,
  ReactToCommunityPostInputSchema,
  RespondToCommunityPollInputSchema,
  ReviewCommunityResourceInputSchema,
  ReviewCommunityPostInputSchema,
  SaveCommunityResourceInputSchema,
  SaveNotificationPreferencesInputSchema,
  UploadCommunityMediaInputSchema,
  type CommunityPost
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp, type DocumentReference, type DocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import sharp from "sharp";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { isCurrentAccess } from "../core/current-access.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};
const adminRoles = new Set(["organization_owner", "ministry_admin"]);

function isAdmin(membership: { roles: readonly string[] }): boolean {
  return membership.roles.some((role) => adminRoles.has(role));
}

function asIso(value: unknown): string | null {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return typeof value === "string" ? value : null;
}

function authorName(request: { auth?: { token: Record<string, unknown> } }): string {
  const name = String(request.auth?.token.name ?? request.auth?.token.email ?? "Community member").trim();
  return name.slice(0, 120) || "Community member";
}

function postProjection(snapshot: DocumentSnapshot): CommunityPost | null {
  const data = snapshot.data() ?? {};
  const parsed = CommunityPostSchema.safeParse({
    organizationId: String(data.organizationId),
    id: snapshot.id,
    authorId: String(data.authorId),
    authorName: String(data.authorName ?? "Community member"),
    audience: data.audience,
    classroomId: data.classroomId ?? null,
    type: data.type,
    title: String(data.title),
    body: String(data.body),
    status: data.status,
    pinned: data.pinned === true,
    allowComments: data.allowComments !== false,
    scheduledAt: asIso(data.scheduledAt),
    publishedAt: asIso(data.publishedAt),
    revision: Number(data.revision ?? 0)
  });
  return parsed.success ? parsed.data : null;
}

function operationResult(snapshot: DocumentSnapshot): Record<string, unknown> {
  return snapshot.get("result") as Record<string, unknown>;
}

function resourceProjection(snapshot: DocumentSnapshot): import("@griggs-kids/domain").CommunityResource | null {
  const data = snapshot.data() ?? {};
  const parsed = CommunityResourceSchema.safeParse({
    organizationId: String(data.organizationId),
    id: snapshot.id,
    title: String(data.title ?? ""),
    description: String(data.description ?? ""),
    category: String(data.category ?? ""),
    externalUrl: String(data.externalUrl ?? ""),
    audience: data.audience,
    classroomId: data.classroomId ?? null,
    pinned: data.pinned === true,
    status: data.status,
    authorId: String(data.authorId ?? ""),
    revision: Number(data.revision ?? 0),
    publishedAt: asIso(data.publishedAt)
  });
  return parsed.success ? parsed.data : null;
}

function pollProjection(snapshot: DocumentSnapshot, viewerHasVoted: boolean, results: Array<{ optionId: string; count: number }>): import("@griggs-kids/domain").CommunityPoll | null {
  const data = snapshot.data() ?? {};
  const parsed = CommunityPollSchema.safeParse({
    postId: snapshot.id,
    options: data.options,
    allowMultiple: data.allowMultiple === true,
    resultsVisibility: data.resultsVisibility,
    closesAt: asIso(data.closesAt)
  });
  if (!parsed.success) return null;
  return { ...parsed.data, viewerHasVoted, results } as import("@griggs-kids/domain").CommunityPoll & { viewerHasVoted: boolean; results: Array<{ optionId: string; count: number }> };
}

function isCurrentGrant(snapshot: DocumentSnapshot, permission: "recordViewAllowed" | "consentAllowed"): boolean {
  if (!snapshot.exists || snapshot.get("status") !== "active" || snapshot.get(permission) !== true) return false;
  const now = Timestamp.now();
  const effectiveAt = snapshot.get("effectiveAt");
  const expiresAt = snapshot.get("expiresAt");
  return (!(effectiveAt instanceof Timestamp) || effectiveAt <= now) && (!(expiresAt instanceof Timestamp) || expiresAt > now);
}

async function activePhotographyConsent(transaction: Transaction, organizationRef: DocumentReference, childId: string, uid: string, allowAdministrativeAccess: boolean): Promise<string> {
  const childRef = organizationRef.collection("children").doc(childId);
  const accessRef = childRef.collection("access").doc(uid);
  const [child, access, responses] = await Promise.all([
    transaction.get(childRef),
    transaction.get(accessRef),
    transaction.get(organizationRef.collection("formResponses").where("childId", "==", childId).limit(50))
  ]);
  if (!child.exists || child.get("status") !== "active" || (!allowAdministrativeAccess && (!isCurrentGrant(access, "recordViewAllowed") || !isCurrentGrant(access, "consentAllowed")))) {
    throw new HttpsError("permission-denied", "The child is not authorized for this media operation.");
  }
  const candidates = responses.docs.filter((response) => {
    if (response.get("consentStatus") !== "active") return false;
    const expiresAt = response.get("consentExpiresAt");
    return !(expiresAt instanceof Timestamp) || expiresAt > Timestamp.now();
  });
  for (const response of candidates) {
    const formId = String(response.get("formId") ?? "");
    const versionId = String(response.get("versionId") ?? "");
    if (!formId || !versionId) continue;
    const version = await transaction.get(organizationRef.collection("forms").doc(formId).collection("versions").doc(versionId));
    if (version.exists && version.get("status") === "published" && version.get("consentCategory") === "photography") return response.id;
  }
  throw new HttpsError("failed-precondition", "Active photography consent is required before publishing this image.");
}

function decodeImage(input: { dataBase64: string; contentType: string }): Buffer {
  const raw = input.dataBase64.includes(",") ? input.dataBase64.slice(input.dataBase64.indexOf(",") + 1) : input.dataBase64;
  const buffer = Buffer.from(raw, "base64");
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) throw new HttpsError("invalid-argument", "Images must be between 1 byte and 5 MB.");
  const validSignature = input.contentType === "image/jpeg"
    ? buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
    : input.contentType === "image/png"
      ? buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      : buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  if (!validSignature) throw new HttpsError("invalid-argument", "The image content does not match its declared type.");
  return buffer;
}

async function requireCommunityMember(transaction: Transaction, organizationRef: DocumentReference, uid: string, permission: "community.read" | "community.create" | "community.moderate") {
  const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), permission);
  await requireFeatureEnabled(transaction, organizationRef, "community");
  return membership;
}

function canSeePost(post: CommunityPost, membership: { roles: readonly string[]; assignedClassroomIds: readonly string[] }, uid: string, authorizedClassroomIds: ReadonlySet<string>): boolean {
  if (post.audience === "organization") return true;
  return isAdmin(membership) || authorizedClassroomIds.has(post.classroomId ?? "") || post.authorId === uid;
}

async function resolveAuthorizedClassrooms(transaction: Transaction, organizationRef: DocumentReference, uid: string, membership: { roles: readonly string[]; assignedClassroomIds: readonly string[] }): Promise<Set<string>> {
  const classrooms = new Set(membership.assignedClassroomIds);
  if (isAdmin(membership)) return classrooms;
  const children = await transaction.get(organizationRef.collection("children").where("status", "==", "active").limit(200));
  if (children.empty) return classrooms;
  const accesses = await transaction.getAll(...children.docs.map((child) => child.ref.collection("access").doc(uid)));
  for (let index = 0; index < children.docs.length; index += 1) {
    const child = children.docs[index];
    const access = accesses[index];
    if (!child || !access) continue;
    const classroomId = child.get("classroomId");
    if (typeof classroomId === "string" && classroomId && isCurrentAccess(access, "recordViewAllowed")) classrooms.add(classroomId);
  }
  return classrooms;
}

export const getCommunityFeed = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = GetCommunityFeedInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Community feed details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const uid = request.auth!.uid;
  const scope = await db.runTransaction(async (transaction) => {
    const membership = await requireCommunityMember(transaction, organizationRef, uid, "community.read");
    const authorizedClassroomIds = await resolveAuthorizedClassrooms(transaction, organizationRef, uid, membership);
    return { membership, authorizedClassroomIds };
  });
  const snapshots = await organizationRef.collection("communityPosts").limit(input.limit ?? 50).get();
  const posts = snapshots.docs
    .map(postProjection)
    .filter((post): post is CommunityPost => post !== null)
    .filter((post) => canSeePost(post, scope.membership, uid, scope.authorizedClassroomIds) && (post.status === "approved" || post.authorId === uid || isAdmin(scope.membership)))
    .sort((left, right) => new Date(right.publishedAt ?? right.scheduledAt ?? 0).getTime() - new Date(left.publishedAt ?? left.scheduledAt ?? 0).getTime());
  const postDetails = await Promise.all(posts.map(async (post) => {
    const postRef = organizationRef.collection("communityPosts").doc(post.id);
    const [comments, reactions, pollSnapshot] = await Promise.all([
      postRef.collection("comments").where("status", "==", "visible").limit(50).get(),
      postRef.collection("reactions").limit(200).get(),
      post.type === "poll" ? postRef.collection("polls").doc("definition").get() : Promise.resolve(null)
    ]);
    const pollResponses = pollSnapshot?.exists
      ? await postRef.collection("polls").doc("definition").collection("responses").limit(500).get()
      : null;
    const viewerHasVoted = pollResponses?.docs.some((response) => response.id === uid) ?? false;
    const resultsAllowed = pollSnapshot?.exists && (
      pollSnapshot.get("resultsVisibility") === "always" ||
      (pollSnapshot.get("resultsVisibility") === "after_vote" && viewerHasVoted)
    );
    const pollResults = resultsAllowed && pollResponses
      ? (pollSnapshot.get("options") as Array<{ id: string }> ?? []).map((option) => ({ optionId: option.id, count: pollResponses.docs.filter((response) => (response.get("optionIds") as string[] ?? []).includes(option.id)).length }))
      : [];
    return {
      post,
      comments: comments.docs.map((comment) => ({ id: comment.id, authorName: String(comment.get("authorName") ?? "Community member"), body: String(comment.get("body") ?? ""), createdAt: asIso(comment.get("createdAt")) })),
      reactionCount: reactions.size,
      reacted: reactions.docs.some((reaction) => reaction.id === uid),
      poll: pollSnapshot?.exists ? pollProjection(pollSnapshot, viewerHasVoted, pollResults) : null
    };
  }));
  const preferencesSnapshot = await organizationRef.collection("notificationPreferences").doc(uid).get();
  const preferences = preferencesSnapshot.exists
    ? NotificationPreferencesSchema.parse({ ...preferencesSnapshot.data(), organizationId: input.organizationId, userId: uid, revision: Number(preferencesSnapshot.get("revision") ?? 0) })
    : { organizationId: input.organizationId, userId: uid, inAppEnabled: true, pushEnabled: true, emailEnabled: true, quietHoursStart: null, quietHoursEnd: null, revision: 0 };
  const children = await organizationRef.collection("children").where("status", "==", "active").limit(100).get();
  const childAccess = await Promise.all(children.docs.map(async (child) => ({ child, access: await child.ref.collection("access").doc(uid).get() })));
  const authorizedChildren = childAccess
    .filter(({ access }) => isAdmin(scope.membership) || (isCurrentAccess(access, "recordViewAllowed") && isCurrentAccess(access, "consentAllowed")))
    .map(({ child }) => ({ id: child.id, preferredName: String(child.get("preferredName") ?? child.get("legalName") ?? child.id) }));
  return { posts: postDetails, preferences, viewer: { userId: uid, administrator: isAdmin(scope.membership), authorizedChildren } };
});

export const createCommunityPost = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = CreateCommunityPostInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Community post details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const postId = `post-${input.idempotencyKey}`;
  const postRef = organizationRef.collection("communityPosts").doc(postId);
  const operationRef = organizationRef.collection("communityOperations").doc(input.idempotencyKey);
  const command = "create_community_post";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireCommunityMember(transaction, organizationRef, uid, "community.create");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return operationResult(existingOperation); }
    if (input.audience === "classroom" && !isAdmin(membership)) throw new HttpsError("permission-denied", "Only ministry administrators may target classroom content.");
    if (input.audience === "classroom") {
      if (!input.classroomId) throw new HttpsError("invalid-argument", "A classroom is required for classroom content.");
      const classroom = await transaction.get(organizationRef.collection("classrooms").doc(input.classroomId));
      if (!classroom.exists || classroom.get("status") !== "active") throw new HttpsError("failed-precondition", "The selected classroom is unavailable.");
    }
    if (input.type === "poll" && (!isAdmin(membership) || !input.poll)) throw new HttpsError("permission-denied", "Only ministry administrators may publish polls.");
    if (input.type !== "poll" && input.poll) throw new HttpsError("invalid-argument", "Poll details require a poll post.");
    if (input.poll && input.poll.options.some((option, index) => input.poll!.options.findIndex((candidate) => candidate.id === option.id) !== index)) throw new HttpsError("invalid-argument", "Poll option identifiers must be unique.");
    const scheduledAt = input.scheduledAt ? Timestamp.fromDate(new Date(input.scheduledAt)) : null;
    const status = isAdmin(membership) ? (scheduledAt ? "scheduled" : "approved") : "pending";
    const result = { postId, status, revision: 1, alreadyCreated: false };
    const now = FieldValue.serverTimestamp();
    transaction.create(postRef, { organizationId: input.organizationId, authorId: uid, authorName: authorName(request), audience: input.audience, classroomId: input.classroomId, type: isAdmin(membership) ? input.type : "parent_post", title: input.title, body: input.body, status, pinned: false, allowComments: input.allowComments, scheduledAt, publishedAt: status === "approved" ? now : null, revision: 1, createdAt: now, updatedAt: now });
    if (input.poll) transaction.create(postRef.collection("polls").doc("definition"), { postId, options: input.poll.options, allowMultiple: input.poll.allowMultiple, resultsVisibility: input.poll.resultsVisibility, closesAt: input.poll.closesAt ? Timestamp.fromDate(new Date(input.poll.closesAt)) : null, createdAt: now });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`community-post-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "community", action: "post_created", actorId: uid, targetType: "community_post", targetId: postId, status, createdAt: now });
    return result;
  });
});

export const reviewCommunityPost = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = ReviewCommunityPostInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Community review details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const postRef = organizationRef.collection("communityPosts").doc(input.postId);
  const operationRef = organizationRef.collection("communityOperations").doc(input.idempotencyKey);
  const command = "review_community_post";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireCommunityMember(transaction, organizationRef, uid, "community.moderate");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const post = await transaction.get(postRef);
    if (!post.exists) throw new HttpsError("not-found", "Community post not found.");
    if (Number(post.get("revision") ?? 0) !== input.expectedRevision) throw new HttpsError("aborted", "The post changed. Reload before reviewing.");
    const status = input.decision === "approve" ? "approved" : input.decision === "reject" ? "rejected" : "archived";
    const revision = input.expectedRevision + 1;
    const result = { postId: input.postId, status, revision, alreadyReviewed: false };
    const now = FieldValue.serverTimestamp();
    transaction.update(postRef, { status, revision, publishedAt: status === "approved" ? now : post.get("publishedAt") ?? null, reviewedAt: now, reviewedBy: uid, reviewReason: input.reason, updatedAt: now, updatedBy: uid });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`community-review-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "community", action: `post_${status}`, actorId: uid, targetType: "community_post", targetId: input.postId, reason: input.reason, createdAt: now });
    return result;
  });
});

export const addCommunityComment = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = AddCommunityCommentInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Community comment details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const postRef = organizationRef.collection("communityPosts").doc(input.postId);
  const commentRef = postRef.collection("comments").doc(`comment-${input.idempotencyKey}`);
  const operationRef = organizationRef.collection("communityOperations").doc(input.idempotencyKey);
  const command = "add_community_comment";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireCommunityMember(transaction, organizationRef, uid, "community.read");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const post = await transaction.get(postRef);
    if (!post.exists || post.get("status") !== "approved" || post.get("allowComments") !== true) throw new HttpsError("failed-precondition", "Comments are unavailable for this post.");
    const projected = postProjection(post);
    const authorizedClassroomIds = await resolveAuthorizedClassrooms(transaction, organizationRef, uid, membership);
    if (!projected || !canSeePost(projected, membership, uid, authorizedClassroomIds)) throw new HttpsError("permission-denied", "This post is outside your authorized community scope.");
    const result = { commentId: commentRef.id, alreadyAdded: false };
    const now = FieldValue.serverTimestamp();
    transaction.create(commentRef, { organizationId: input.organizationId, postId: input.postId, authorId: uid, authorName: authorName(request), body: input.body, status: "visible", createdAt: now });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
    return result;
  });
});

export const reactToCommunityPost = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = ReactToCommunityPostInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Community reaction details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const postRef = organizationRef.collection("communityPosts").doc(input.postId);
  const reactionRef = postRef.collection("reactions").doc(uid);
  const operationRef = organizationRef.collection("communityOperations").doc(input.idempotencyKey);
  const command = "react_to_community_post";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireCommunityMember(transaction, organizationRef, uid, "community.read");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const post = await transaction.get(postRef);
    if (!post.exists || post.get("status") !== "approved") throw new HttpsError("failed-precondition", "Reactions are unavailable for this post.");
    const projected = postProjection(post);
    const authorizedClassroomIds = await resolveAuthorizedClassrooms(transaction, organizationRef, uid, membership);
    if (!projected || !canSeePost(projected, membership, uid, authorizedClassroomIds)) throw new HttpsError("permission-denied", "This post is outside your authorized community scope.");
    const existingReaction = await transaction.get(reactionRef);
    const active = existingReaction.exists && existingReaction.get("reaction") === input.reaction;
    const now = FieldValue.serverTimestamp();
    if (active) transaction.delete(reactionRef); else transaction.set(reactionRef, { organizationId: input.organizationId, userId: uid, reaction: input.reaction, updatedAt: now });
    const result = { active: !active, reaction: input.reaction, alreadyApplied: false };
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
    return result;
  });
});

export const respondToCommunityPoll = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = RespondToCommunityPollInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Poll response details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const postRef = organizationRef.collection("communityPosts").doc(input.postId);
  const pollRef = postRef.collection("polls").doc("definition");
  const responseRef = pollRef.collection("responses").doc(uid);
  const operationRef = organizationRef.collection("communityOperations").doc(input.idempotencyKey);
  const command = "respond_to_community_poll";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireCommunityMember(transaction, organizationRef, uid, "community.read");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const [post, poll, existingResponse] = await Promise.all([transaction.get(postRef), transaction.get(pollRef), transaction.get(responseRef)]);
    if (!post.exists || post.get("status") !== "approved" || !poll.exists) throw new HttpsError("failed-precondition", "This poll is not available.");
    const projected = postProjection(post);
    const authorizedClassroomIds = await resolveAuthorizedClassrooms(transaction, organizationRef, uid, membership);
    if (!projected || !canSeePost(projected, membership, uid, authorizedClassroomIds)) throw new HttpsError("permission-denied", "This poll is outside your authorized community scope.");
    const closesAt = poll.get("closesAt");
    if (closesAt instanceof Timestamp && closesAt <= Timestamp.now()) throw new HttpsError("failed-precondition", "This poll is closed.");
    const options = poll.get("options") as Array<{ id: string; label: string }> ?? [];
    const validIds = new Set(options.map((option) => option.id));
    const uniqueIds = [...new Set(input.optionIds)];
    if (uniqueIds.length !== input.optionIds.length || uniqueIds.some((optionId) => !validIds.has(optionId))) throw new HttpsError("invalid-argument", "Choose only available poll options.");
    if (poll.get("allowMultiple") !== true && uniqueIds.length !== 1) throw new HttpsError("invalid-argument", "Choose one poll option.");
    const now = FieldValue.serverTimestamp();
    transaction.set(responseRef, { organizationId: input.organizationId, postId: input.postId, userId: uid, optionIds: uniqueIds, updatedAt: now }, { merge: false });
    const result = { postId: input.postId, optionIds: uniqueIds, alreadyResponded: existingResponse.exists };
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`community-poll-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "community", action: existingResponse.exists ? "poll_response_changed" : "poll_responded", actorId: uid, targetType: "community_poll", targetId: input.postId, createdAt: now });
    return result;
  });
});

export const getCommunityResources = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = GetCommunityResourcesInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Community resource details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const scope = await db.runTransaction(async (transaction) => {
    const membership = await requireCommunityMember(transaction, organizationRef, uid, "community.read");
    const authorizedClassroomIds = await resolveAuthorizedClassrooms(transaction, organizationRef, uid, membership);
    return { membership, authorizedClassroomIds };
  });
  const snapshots = await organizationRef.collection("communityResources").limit(input.limit ?? 50).get();
  const resources = snapshots.docs.map(resourceProjection).filter((resource): resource is NonNullable<ReturnType<typeof resourceProjection>> => resource !== null).filter((resource) => {
    if (resource.status !== "published" && resource.authorId !== uid && !isAdmin(scope.membership)) return false;
    return resource.audience === "organization" || isAdmin(scope.membership) || scope.authorizedClassroomIds.has(resource.classroomId ?? "");
  }).sort((left, right) => Number(right.pinned) - Number(left.pinned) || new Date(right.publishedAt ?? 0).getTime() - new Date(left.publishedAt ?? 0).getTime());
  return { resources };
});

export const saveCommunityResource = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SaveCommunityResourceInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Community resource details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const resourceId = input.id ?? `resource-${input.idempotencyKey}`;
  const resourceRef = organizationRef.collection("communityResources").doc(resourceId);
  const operationRef = organizationRef.collection("communityOperations").doc(input.idempotencyKey);
  const command = "save_community_resource";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireCommunityMember(transaction, organizationRef, uid, "community.moderate");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return operationResult(existingOperation); }
    if (!isAdmin(membership)) throw new HttpsError("permission-denied", "Only ministry administrators may manage resources.");
    if (input.audience === "classroom") {
      if (!input.classroomId) throw new HttpsError("invalid-argument", "A classroom is required for classroom resources.");
      const classroom = await transaction.get(organizationRef.collection("classrooms").doc(input.classroomId));
      if (!classroom.exists || classroom.get("status") !== "active") throw new HttpsError("failed-precondition", "The selected classroom is unavailable.");
    }
    const existing = await transaction.get(resourceRef);
    const currentRevision = Number(existing.get("revision") ?? 0);
    if (input.id && !existing.exists) throw new HttpsError("not-found", "The resource was not found.");
    if (input.id && input.expectedRevision !== undefined && input.expectedRevision !== currentRevision) throw new HttpsError("aborted", "The resource changed. Reload before saving.");
    const status = input.publish ? "published" : existing.get("status") === "published" ? "published" : "draft";
    const revision = currentRevision + 1;
    const now = FieldValue.serverTimestamp();
    const result = { resourceId, status, revision, alreadySaved: false };
    transaction.set(resourceRef, { organizationId: input.organizationId, id: resourceId, title: input.title, description: input.description, category: input.category, externalUrl: input.externalUrl, audience: input.audience, classroomId: input.classroomId, pinned: input.pinned, status, authorId: existing.get("authorId") ?? uid, revision, publishedAt: status === "published" ? (existing.get("publishedAt") ?? now) : null, updatedAt: now, createdAt: existing.get("createdAt") ?? now }, { merge: false });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`community-resource-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "community", action: "resource_saved", actorId: uid, targetType: "community_resource", targetId: resourceId, status, createdAt: now });
    return result;
  });
});

export const reviewCommunityResource = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = ReviewCommunityResourceInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Community resource review details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const resourceRef = organizationRef.collection("communityResources").doc(input.resourceId);
  const operationRef = organizationRef.collection("communityOperations").doc(input.idempotencyKey);
  const command = "review_community_resource";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireCommunityMember(transaction, organizationRef, uid, "community.moderate");
    if (!isAdmin(membership)) throw new HttpsError("permission-denied", "Only ministry administrators may review resources.");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const resource = await transaction.get(resourceRef);
    if (!resource.exists) throw new HttpsError("not-found", "The resource was not found.");
    if (Number(resource.get("revision") ?? 0) !== input.expectedRevision) throw new HttpsError("aborted", "The resource changed. Reload before reviewing.");
    const status = input.decision === "approve" ? "published" : input.decision === "reject" ? "rejected" : "archived";
    const result = { resourceId: input.resourceId, status, revision: input.expectedRevision + 1, alreadyReviewed: false };
    const now = FieldValue.serverTimestamp();
    transaction.update(resourceRef, { status, revision: input.expectedRevision + 1, publishedAt: status === "published" ? now : resource.get("publishedAt") ?? null, reviewedAt: now, reviewedBy: uid, reviewReason: input.reason, updatedAt: now });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`community-resource-review-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "community", action: `resource_${status}`, actorId: uid, targetType: "community_resource", targetId: input.resourceId, reason: input.reason, createdAt: now });
    return result;
  });
});

export const uploadCommunityMedia = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = UploadCommunityMediaInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Community image details are invalid.");
  const input = parsed.data;
  const buffer = decodeImage(input);
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const operationRef = organizationRef.collection("communityOperations").doc(input.idempotencyKey);
  const mediaId = `media-${input.idempotencyKey}`;
  const mediaRef = organizationRef.collection("communityMedia").doc(mediaId);
  const command = "upload_community_media";
  const hash = requestHash(uid, command, input);
  const reservation = await db.runTransaction(async (transaction) => {
    const membership = await requireCommunityMember(transaction, organizationRef, uid, "community.create");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) {
      assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash });
      return { existing: true, result: operationResult(existingOperation) };
    }
    const post = await transaction.get(organizationRef.collection("communityPosts").doc(input.postId));
    if (!post.exists || !["pending", "approved", "scheduled"].includes(String(post.get("status")))) throw new HttpsError("failed-precondition", "Media can only be attached to an active community post.");
    if (post.get("authorId") !== uid && !isAdmin(membership)) throw new HttpsError("permission-denied", "Only the post author or an administrator may attach media.");
    const consentResponseId = await activePhotographyConsent(transaction, organizationRef, input.childId, uid, isAdmin(membership));
    const sourcePath = `organizations/${input.organizationId}/community-quarantine/${mediaId}/source`;
    const processedPath = `organizations/${input.organizationId}/community/${input.postId}/${mediaId}/processed.webp`;
    const thumbnailPath = `organizations/${input.organizationId}/community/${input.postId}/${mediaId}/thumbnail.webp`;
    const result = { mediaId, postId: input.postId, status: "processing", storagePath: processedPath, thumbnailPath, alreadyProcessed: false };
    const now = FieldValue.serverTimestamp();
    transaction.create(mediaRef, { organizationId: input.organizationId, mediaId, postId: input.postId, childId: input.childId, consentResponseId, status: "processing", sourcePath, storagePath: processedPath, thumbnailPath, contentType: "image/webp", createdBy: uid, createdAt: now, updatedAt: now });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
    return { existing: false, result };
  });
  if (reservation.existing) return reservation.result;

  const bucket = getStorage().bucket();
  const sourcePath = `organizations/${input.organizationId}/community-quarantine/${mediaId}/source`;
  const processedPath = `organizations/${input.organizationId}/community/${input.postId}/${mediaId}/processed.webp`;
  const thumbnailPath = `organizations/${input.organizationId}/community/${input.postId}/${mediaId}/thumbnail.webp`;
  const sourceFile = bucket.file(sourcePath);
  try {
    await sourceFile.save(buffer, { resumable: false, metadata: { contentType: input.contentType, metadata: { quarantine: "true", mediaId } } });
    const source = sharp(buffer, { failOn: "error" });
    const metadata = await source.metadata();
    if (!metadata.width || !metadata.height || metadata.width > 10_000 || metadata.height > 10_000) throw new HttpsError("invalid-argument", "The image dimensions are not supported.");
    const processed = await sharp(buffer).rotate().resize({ width: 2_000, height: 2_000, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    const thumbnail = await sharp(buffer).rotate().resize({ width: 400, height: 400, fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    await Promise.all([
      bucket.file(processedPath).save(processed, { resumable: false, metadata: { contentType: "image/webp", metadata: { mediaId, sourceRemoved: "true" } } }),
      bucket.file(thumbnailPath).save(thumbnail, { resumable: false, metadata: { contentType: "image/webp", metadata: { mediaId, sourceRemoved: "true" } } })
    ]);
    const ready = await db.runTransaction(async (transaction) => {
      const post = await transaction.get(organizationRef.collection("communityPosts").doc(input.postId));
      if (!post.exists || !["pending", "approved", "scheduled"].includes(String(post.get("status")))) throw new HttpsError("failed-precondition", "The community post is no longer publishable.");
      const membership = await requireCommunityMember(transaction, organizationRef, uid, "community.create");
      const consentResponseId = await activePhotographyConsent(transaction, organizationRef, input.childId, uid, isAdmin(membership));
      const now = FieldValue.serverTimestamp();
      const result = { mediaId, postId: input.postId, status: "ready", storagePath: processedPath, thumbnailPath, alreadyProcessed: false };
      transaction.update(mediaRef, { status: "ready", consentResponseId, processedAt: now, sourceDeletedAt: now, bytes: processed.byteLength, thumbnailBytes: thumbnail.byteLength, updatedAt: now });
      transaction.update(operationRef, { result, completedAt: now });
      transaction.create(organizationRef.collection("auditLogs").doc(`community-media-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "community", action: "community_media_processed", actorId: uid, targetType: "community_media", targetId: mediaId, postId: input.postId, childId: input.childId, consentResponseId, createdAt: now });
      return result;
    });
    return ready;
  } catch (error) {
    await Promise.allSettled([bucket.file(processedPath).delete(), bucket.file(thumbnailPath).delete(), mediaRef.update({ status: "rejected", rejectionCode: error instanceof HttpsError ? error.code : "processing_failed", updatedAt: FieldValue.serverTimestamp() }), operationRef.update({ result: { mediaId, postId: input.postId, status: "rejected", alreadyProcessed: false }, completedAt: FieldValue.serverTimestamp() })]);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("invalid-argument", "The image could not be safely processed.");
  } finally {
    await sourceFile.delete().catch(() => undefined);
  }
});

export const saveNotificationPreferences = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SaveNotificationPreferencesInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Notification preferences are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const preferencesRef = organizationRef.collection("notificationPreferences").doc(uid);
  const operationRef = organizationRef.collection("communityOperations").doc(input.idempotencyKey);
  const command = "save_notification_preferences";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), "community.read");
    await requireFeatureEnabled(transaction, organizationRef, "communications");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const existing = await transaction.get(preferencesRef);
    const revision = Number(existing.get("revision") ?? 0);
    if (input.expectedRevision !== undefined && revision !== input.expectedRevision) throw new HttpsError("aborted", "Notification preferences changed. Reload before saving.");
    const next = { organizationId: input.organizationId, userId: uid, ...input.preferences, revision: revision + 1 };
    NotificationPreferencesSchema.parse(next);
    const result = { revision: next.revision, alreadySaved: false };
    const now = FieldValue.serverTimestamp();
    transaction.set(preferencesRef, { ...next, updatedAt: now, updatedBy: uid });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
    return result;
  });
});
