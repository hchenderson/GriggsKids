import {
  AddCommunityCommentInputSchema,
  CommunityPostSchema,
  CreateCommunityPostInputSchema,
  GetCommunityFeedInputSchema,
  NotificationPreferencesSchema,
  ReactToCommunityPostInputSchema,
  ReviewCommunityPostInputSchema,
  SaveNotificationPreferencesInputSchema,
  type CommunityPost
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp, type DocumentReference, type DocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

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
    const [comments, reactions] = await Promise.all([
      postRef.collection("comments").where("status", "==", "visible").limit(50).get(),
      postRef.collection("reactions").limit(200).get()
    ]);
    return {
      post,
      comments: comments.docs.map((comment) => ({ id: comment.id, authorName: String(comment.get("authorName") ?? "Community member"), body: String(comment.get("body") ?? ""), createdAt: asIso(comment.get("createdAt")) })),
      reactionCount: reactions.size,
      reacted: reactions.docs.some((reaction) => reaction.id === uid)
    };
  }));
  const preferencesSnapshot = await organizationRef.collection("notificationPreferences").doc(uid).get();
  const preferences = preferencesSnapshot.exists
    ? NotificationPreferencesSchema.parse({ ...preferencesSnapshot.data(), organizationId: input.organizationId, userId: uid, revision: Number(preferencesSnapshot.get("revision") ?? 0) })
    : { organizationId: input.organizationId, userId: uid, inAppEnabled: true, pushEnabled: true, emailEnabled: true, quietHoursStart: null, quietHoursEnd: null, revision: 0 };
  return { posts: postDetails, preferences, viewer: { userId: uid, administrator: isAdmin(scope.membership) } };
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
    const scheduledAt = input.scheduledAt ? Timestamp.fromDate(new Date(input.scheduledAt)) : null;
    const status = isAdmin(membership) ? (scheduledAt ? "scheduled" : "approved") : "pending";
    const result = { postId, status, revision: 1, alreadyCreated: false };
    const now = FieldValue.serverTimestamp();
    transaction.create(postRef, { organizationId: input.organizationId, authorId: uid, authorName: authorName(request), audience: input.audience, classroomId: input.classroomId, type: isAdmin(membership) ? input.type : "parent_post", title: input.title, body: input.body, status, pinned: false, allowComments: input.allowComments, scheduledAt, publishedAt: status === "approved" ? now : null, revision: 1, createdAt: now, updatedAt: now });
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
