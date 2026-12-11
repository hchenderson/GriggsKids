"use client";

import { Bell, Check, Heart, MessageCircle, Megaphone, Pin, Send, ShieldCheck, ThumbsUp, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, isFirebaseConfigured } from "@/lib/firebase/client";
import { addCommunityCommentCommand, createCommunityPostCommand, getCommunityFeedCommand, reactToCommunityPostCommand, reviewCommunityPostCommand, saveNotificationPreferencesCommand, type CommunityFeed } from "@/lib/firebase/commands";

function statusTone(status: string): "neutral" | "success" | "warning" | "danger" | "info" {
  if (status === "approved") return "success";
  if (status === "pending" || status === "scheduled") return "info";
  if (status === "rejected" || status === "archived") return "danger";
  return "warning";
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "—" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function CommunityCenter() {
  const organizationId = getConfiguredOrganizationId();
  const [data, setData] = useState<CommunityFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [comment, setComment] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    if (!organizationId || !isFirebaseConfigured()) { setLoading(false); return; }
    try { setData(await getCommunityFeedCommand({ organizationId, limit: 50 })); setError(null); } catch { setError("Community records are unavailable or this account is not authorized."); } finally { setLoading(false); }
  }, [organizationId]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function createPost() {
    if (!organizationId || !title.trim() || !body.trim()) return;
    setBusy(true); setError(null); setMessage(null);
    try { const result = await createCommunityPostCommand({ organizationId, idempotencyKey: crypto.randomUUID(), audience: "organization", classroomId: null, type: data?.viewer.administrator ? "announcement" : "parent_post", title: title.trim(), body: body.trim(), allowComments: true, scheduledAt: data?.viewer.administrator && scheduledAt ? new Date(scheduledAt).toISOString() : null }); setTitle(""); setBody(""); setScheduledAt(""); setMessage(result.status === "pending" ? "Post submitted for administrative review." : result.status === "scheduled" ? "Announcement scheduled for the authorized community feed." : "Announcement published to the authorized community feed."); await refresh(); } catch { setError("Post was not saved. Parent contributions require administrative review."); } finally { setBusy(false); }
  }

  async function review(postId: string, revision: number, decision: "approve" | "reject") {
    if (!organizationId) return;
    setBusy(true); setError(null); setMessage(null);
    try { await reviewCommunityPostCommand({ organizationId, postId, expectedRevision: revision, decision, reason: decision === "approve" ? "Synthetic moderation review completed." : "Synthetic moderation review requires revision.", idempotencyKey: crypto.randomUUID() }); setMessage(`Post ${decision === "approve" ? "approved" : "rejected"}.`); await refresh(); } catch { setError("The post changed or is no longer available for review."); } finally { setBusy(false); }
  }

  async function addComment(postId: string) {
    if (!organizationId || !comment[postId]?.trim()) return;
    setBusy(true); setError(null); setMessage(null);
    try { await addCommunityCommentCommand({ organizationId, postId, body: comment[postId].trim(), idempotencyKey: crypto.randomUUID() }); setComment((current) => ({ ...current, [postId]: "" })); setMessage("Comment added to the private feed."); await refresh(); } catch { setError("Comment was not added. The post may be closed or outside your authorized scope."); } finally { setBusy(false); }
  }

  async function react(postId: string) {
    if (!organizationId) return;
    setBusy(true); setError(null);
    try { await reactToCommunityPostCommand({ organizationId, postId, reaction: "like", idempotencyKey: crypto.randomUUID() }); await refresh(); } catch { setError("Reaction was not saved."); } finally { setBusy(false); }
  }

  async function savePreferences(value: boolean) {
    if (!organizationId || !data) return;
    setBusy(true); setError(null);
    try { await saveNotificationPreferencesCommand({ organizationId, idempotencyKey: crypto.randomUUID(), expectedRevision: data.preferences.revision, preferences: { inAppEnabled: value, pushEnabled: value, emailEnabled: data.preferences.emailEnabled, quietHoursStart: data.preferences.quietHoursStart, quietHoursEnd: data.preferences.quietHoursEnd } }); setMessage("Notification preferences saved."); await refresh(); } catch { setError("Notification preferences changed elsewhere. Reload and try again."); } finally { setBusy(false); }
  }

  if (!isFirebaseConfigured() || !organizationId) return <Card className="p-6 text-sm text-slate-600">Connect the isolated local emulator or staging Firebase environment to use the private community.</Card>;
  if (loading) return <Card className="p-6 text-sm text-slate-600">Loading authorized community posts…</Card>;
  const pending = data?.posts.filter(({ post }) => post.status === "pending") ?? [];
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-2"><Badge tone="success">Private authorized feed</Badge><span className="text-sm text-slate-500">Only approved posts and permitted operational projections are returned.</span></div>
    {error ? <div className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-700" role="alert">{error}</div> : null}
    {message ? <div className="rounded-2xl bg-emerald-50 p-4 text-sm font-medium text-emerald-700" role="status">{message}</div> : null}
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="space-y-5">
        <Card className="p-5"><div className="flex items-center gap-3"><Megaphone className="size-5 text-ocean-700" /><div><h2 className="font-extrabold">Share with the ministry</h2><p className="text-sm text-slate-500">Parent posts remain pending until an authorized administrator reviews them.</p></div></div><div className="mt-4 grid gap-3"><label><span className="label">Title</span><input className="input" maxLength={160} onChange={(event) => setTitle(event.target.value)} placeholder="A short family update" value={title} /></label><label><span className="label">Message</span><textarea className="input min-h-28" maxLength={5000} onChange={(event) => setBody(event.target.value)} placeholder="Write a helpful, ministry-appropriate update." value={body} /></label>{data?.viewer.administrator ? <label><span className="label">Publish time (optional)</span><input className="input" min={new Date().toISOString().slice(0, 16)} onChange={(event) => setScheduledAt(event.target.value)} type="datetime-local" value={scheduledAt} /><span className="field-help">Scheduled posts are published by the server maintenance job; a missed run is safe to retry.</span></label> : null}<Button className="w-fit" disabled={busy || !title.trim() || !body.trim()} onClick={() => void createPost()} variant="ocean"><Send className="size-4" />Submit post</Button></div></Card>
        {data?.posts.map(({ post, comments, reactionCount, reacted }) => <Card className="overflow-hidden" key={post.id}><div className={post.pinned ? "bg-ink p-6 text-white" : "p-6"}><div className="flex flex-wrap items-center gap-2"><Badge tone={statusTone(post.status)}>{post.status}</Badge>{post.pinned ? <Badge className="bg-sun text-ink ring-0"><Pin className="mr-1 size-3" />Pinned</Badge> : null}<span className="text-xs text-slate-500">{post.type.replace("_", " ")} · {formatDate(post.publishedAt)}</span></div><h2 className="mt-3 text-xl font-extrabold">{post.title}</h2><p className="mt-3 whitespace-pre-wrap leading-7 text-slate-600">{post.body}</p><p className="mt-4 text-xs text-slate-500">Posted by {post.authorName} · revision {post.revision}</p></div><div className="flex flex-wrap items-center gap-4 border-t border-slate-100 px-6 py-4 text-sm"><Button disabled={busy || post.status !== "approved"} onClick={() => void react(post.id)} size="sm" variant={reacted ? "ocean" : "secondary"}><Heart className="size-4" />{reactionCount}</Button><span className="flex items-center gap-1.5 text-slate-500"><MessageCircle className="size-4" />{comments.length}</span></div>{comments.length > 0 ? <div className="space-y-2 border-t border-slate-100 px-6 py-4">{comments.map((item) => <div className="rounded-xl bg-slate-50 p-3 text-sm" key={item.id}><p className="font-bold">{item.authorName}</p><p className="mt-1 text-slate-600">{item.body}</p></div>)}</div> : null}{post.allowComments && post.status === "approved" ? <div className="flex gap-2 border-t border-slate-100 p-4"><input aria-label={`Comment on ${post.title}`} className="input" maxLength={1000} onChange={(event) => setComment((current) => ({ ...current, [post.id]: event.target.value }))} placeholder="Add a comment" value={comment[post.id] ?? ""} /><Button disabled={busy || !comment[post.id]?.trim()} onClick={() => void addComment(post.id)} size="sm" variant="secondary"><MessageCircle className="size-4" />Comment</Button></div> : null}</Card>)}
        {data?.posts.length === 0 ? <Card className="p-8 text-center text-sm text-slate-500">No approved posts are available for this account.</Card> : null}
      </div>
      <aside className="space-y-5">
        {data?.viewer.administrator ? <Card className="p-5"><div className="flex items-center gap-2"><ShieldCheck className="size-5 text-ocean-700" /><h2 className="font-extrabold">Moderation queue</h2></div><p className="mt-2 text-sm text-slate-500">{pending.length} pending post{pending.length === 1 ? "" : "s"} require review.</p><div className="mt-4 space-y-3">{pending.map(({ post }) => <div className="rounded-xl border border-slate-200 p-3" key={post.id}><p className="font-bold">{post.title}</p><p className="mt-1 line-clamp-2 text-sm text-slate-600">{post.body}</p><div className="mt-3 flex gap-2"><Button disabled={busy} onClick={() => void review(post.id, post.revision, "approve")} size="sm" variant="ocean"><Check className="size-4" />Approve</Button><Button disabled={busy} onClick={() => void review(post.id, post.revision, "reject")} size="sm" variant="ghost"><X className="size-4" />Reject</Button></div></div>)}</div></Card> : null}
        <Card className="p-5"><div className="flex items-center gap-2"><Bell className="size-5 text-ocean-700" /><h2 className="font-extrabold">Notification preferences</h2></div><p className="mt-2 text-sm text-slate-500">In-app and push preferences are stored per account. Delivery is not claimed until the approved provider integration is enabled.</p><Button className="mt-4 w-full" disabled={busy} onClick={() => void savePreferences(!data?.preferences.inAppEnabled)} variant="secondary">{data?.preferences.inAppEnabled ? "Pause in-app and push" : "Enable in-app and push"}</Button></Card>
        <Card className="p-5"><div className="flex items-center gap-2 text-slate-500"><ThumbsUp className="size-4" /><p className="text-sm font-semibold">Media processing is intentionally unavailable until consent-aware quarantine, compression, and EXIF removal are deployed.</p></div></Card>
      </aside>
    </div>
  </div>;
}
