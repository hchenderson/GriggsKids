"use client";

import { Bell, Check, Heart, Link2, MessageCircle, Megaphone, Pin, Send, ShieldCheck, ThumbsUp, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, isFirebaseConfigured } from "@/lib/firebase/client";
import { addCommunityCommentCommand, createCommunityPostCommand, getCommunityFeedCommand, getCommunityResourcesCommand, getNotificationDeliveryReportCommand, reactToCommunityPostCommand, respondToCommunityPollCommand, reviewCommunityPostCommand, reviewCommunityResourceCommand, saveCommunityResourceCommand, saveNotificationPreferencesCommand, uploadCommunityMediaCommand, type CommunityFeed } from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";
import { registerWebPushDevice } from "@/lib/firebase/messaging";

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

function PollCard({ poll, busy, onVote }: { poll: import("@griggs-kids/domain").CommunityPoll & { viewerHasVoted: boolean; results: Array<{ optionId: string; count: number }> }; busy: boolean; onVote: (optionIds: string[]) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const total = poll.results.reduce((sum, result) => sum + result.count, 0);
  const toggle = (optionId: string) => setSelected((current) => poll.allowMultiple ? current.includes(optionId) ? current.filter((id) => id !== optionId) : [...current, optionId] : [optionId]);
  return <div className="mt-4 rounded-xl border border-ocean-100 bg-white/80 p-4 text-slate-800"><p className="text-sm font-bold">Community poll</p><div className="mt-3 space-y-2">{poll.options.map((option) => { const count = poll.results.find((result) => result.optionId === option.id)?.count ?? 0; const percent = total === 0 ? 0 : Math.round(count / total * 100); return <label className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm" key={option.id}><input checked={selected.includes(option.id)} onChange={() => toggle(option.id)} type={poll.allowMultiple ? "checkbox" : "radio"} /> <span className="flex-1">{option.label}</span>{poll.results.length > 0 ? <span className="text-xs font-bold text-slate-500">{percent}%</span> : null}</label>; })}</div><div className="mt-3 flex items-center justify-between gap-3"><span className="text-xs text-slate-500">{poll.viewerHasVoted ? "Response recorded; you may change it while open." : "Your response is private to ministry administrators."}</span><Button disabled={busy || selected.length === 0} onClick={() => onVote(selected)} size="sm" variant="ocean">Save response</Button></div></div>;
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
  const [mediaChildId, setMediaChildId] = useState("");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [resources, setResources] = useState<import("@griggs-kids/domain").CommunityResource[]>([]);
  const [postType, setPostType] = useState<"announcement" | "poll">("announcement");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [resultsVisibility, setResultsVisibility] = useState<"after_vote" | "always" | "never">("after_vote");
  const [resourceTitle, setResourceTitle] = useState("");
  const [resourceDescription, setResourceDescription] = useState("");
  const [resourceCategory, setResourceCategory] = useState("");
  const [resourceUrl, setResourceUrl] = useState("");
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [deliveryReport, setDeliveryReport] = useState<Awaited<ReturnType<typeof getNotificationDeliveryReportCommand>> | null>(null);

  const refresh = useCallback(async () => {
    if (!organizationId || !isFirebaseConfigured()) { setLoading(false); return; }
    try {
      const [feed, resourceResult] = await Promise.all([getCommunityFeedCommand({ organizationId, limit: 50 }), getCommunityResourcesCommand({ organizationId, limit: 50 })]);
      setData(feed); setResources(resourceResult.resources);
      if (feed.viewer.administrator) setDeliveryReport(await getNotificationDeliveryReportCommand({ organizationId, limit: 10 }));
      else setDeliveryReport(null);
      setError(null);
    } catch { setError("Community records are unavailable or this account is not authorized."); } finally { setLoading(false); }
  }, [organizationId]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function createPost() {
    if (!organizationId || !title.trim() || !body.trim()) return;
    setBusy(true); setError(null); setMessage(null);
    try { const poll = postType === "poll" ? { options: pollOptions.map((label, index) => ({ id: `option-${index + 1}`, label: label.trim() })).filter((option) => option.label), allowMultiple, resultsVisibility, closesAt: null } : null; if (poll && poll.options.length < 2) throw new Error("poll_options"); const result = await createCommunityPostCommand({ organizationId, idempotencyKey: crypto.randomUUID(), audience: "organization", classroomId: null, type: data?.viewer.administrator ? postType : "parent_post", title: title.trim(), body: body.trim(), allowComments: true, scheduledAt: data?.viewer.administrator && scheduledAt ? new Date(scheduledAt).toISOString() : null, poll }); setTitle(""); setBody(""); setScheduledAt(""); setPollOptions(["", ""]); setMessage(result.status === "pending" ? "Post submitted for administrative review." : result.status === "scheduled" ? "Announcement scheduled for the authorized community feed." : "Announcement published to the authorized community feed."); await refresh(); } catch { setError(postType === "poll" ? "Polls need at least two options and an authorized administrator." : "Post was not saved. Parent contributions require administrative review."); } finally { setBusy(false); }
  }

  async function vote(postId: string, optionIds: string[]) {
    if (!organizationId || optionIds.length === 0) return;
    setBusy(true); setError(null);
    try { await respondToCommunityPollCommand({ organizationId, postId, optionIds, idempotencyKey: crypto.randomUUID() }); setMessage("Poll response saved. You may change it while the poll is open."); await refresh(); } catch { setError("Poll response was not saved. The poll may be closed or outside your authorized scope."); } finally { setBusy(false); }
  }

  async function saveResource() {
    if (!organizationId || !resourceTitle.trim() || !resourceDescription.trim() || !resourceCategory.trim() || !resourceUrl.trim()) return;
    setBusy(true); setError(null); setMessage(null);
    try { await saveCommunityResourceCommand({ organizationId, idempotencyKey: crypto.randomUUID(), title: resourceTitle.trim(), description: resourceDescription.trim(), category: resourceCategory.trim(), externalUrl: resourceUrl.trim(), audience: "organization", classroomId: null, pinned: false, publish: true }); setResourceTitle(""); setResourceDescription(""); setResourceCategory(""); setResourceUrl(""); setMessage("Resource published to the private community resource library."); await refresh(); } catch { setError("Resource was not saved. Only authorized administrators may publish safe external resources."); } finally { setBusy(false); }
  }

  async function archiveResource(resource: import("@griggs-kids/domain").CommunityResource) {
    if (!organizationId) return;
    setBusy(true); setError(null);
    try { await reviewCommunityResourceCommand({ organizationId, resourceId: resource.id, expectedRevision: resource.revision, decision: "archive", reason: "Archived during synthetic moderation review.", idempotencyKey: crypto.randomUUID() }); setMessage("Resource archived."); await refresh(); } catch { setError("The resource changed or is no longer available."); } finally { setBusy(false); }
  }

  async function enablePush() {
    if (!organizationId) return;
    setNotificationBusy(true); setError(null); setMessage(null);
    try {
      const result = await registerWebPushDevice(organizationId);
      if (result.status === "unsupported") { setError("Push registration is unavailable in this browser or local emulator. Use an installed HTTPS PWA for supported testing."); return; }
      if (result.status === "denied") { setError("Browser notification permission is denied. Review the browser permission before trying again."); return; }
      setMessage("This device is registered for authorized ministry notifications. Physical delivery remains a separate acceptance test.");
    } catch { setError("The device could not be registered. No external notification was sent."); } finally { setNotificationBusy(false); }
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

  async function uploadMedia() {
    if (!organizationId || !mediaChildId || !mediaFile || !data?.viewer.administrator) return;
    if (mediaFile.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(mediaFile.type)) { setError("Choose a JPEG, PNG, or WebP image no larger than 5 MB."); return; }
    setBusy(true); setError(null); setMessage(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error("read_failed")); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(mediaFile); });
      const idempotencyKey = crypto.randomUUID();
      const outcome = await executeWithOutcomeRecovery({ organizationId, command: "upload_community_media", idempotencyKey, execute: (key) => uploadCommunityMediaCommand({ organizationId, postId: data.posts.find(({ post }) => post.status === "approved")?.post.id ?? "", childId: mediaChildId, idempotencyKey: key, contentType: mediaFile.type as "image/jpeg" | "image/png" | "image/webp", fileName: mediaFile.name, dataBase64: dataUrl }) });
      if (outcome.status === "unknown") { setError("Media processing is still unknown. Review the operation before retrying with the same identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      setMediaFile(null); setMessage("The image was validated, stripped of metadata, compressed, and added to the private media projection.");
    } catch { setError("The image was not processed. Confirm an approved post, active photography consent, and administrator access."); } finally { setBusy(false); }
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
        <Card className="p-5"><div className="flex items-center gap-3"><Megaphone className="size-5 text-ocean-700" /><div><h2 className="font-extrabold">Share with the ministry</h2><p className="text-sm text-slate-500">Parent posts remain pending until an authorized administrator reviews them.</p></div></div><div className="mt-4 grid gap-3">{data?.viewer.administrator ? <label><span className="label">Content type</span><select className="input" onChange={(event) => setPostType(event.target.value as "announcement" | "poll")} value={postType}><option value="announcement">Announcement</option><option value="poll">Poll</option></select></label> : null}<label><span className="label">Title</span><input className="input" maxLength={160} onChange={(event) => setTitle(event.target.value)} placeholder="A short family update" value={title} /></label><label><span className="label">Message</span><textarea className="input min-h-28" maxLength={5000} onChange={(event) => setBody(event.target.value)} placeholder="Write a helpful, ministry-appropriate update." value={body} /></label>{postType === "poll" && data?.viewer.administrator ? <div className="grid gap-2 rounded-xl bg-slate-50 p-3"><p className="text-sm font-bold">Poll options</p>{pollOptions.map((option, index) => <input className="input" key={index} maxLength={160} onChange={(event) => setPollOptions((current) => current.map((value, item) => item === index ? event.target.value : value))} placeholder={`Option ${index + 1}`} value={option} />)}<Button onClick={() => setPollOptions((current) => [...current, ""])} size="sm" variant="ghost">Add option</Button><label className="flex items-center gap-2 text-sm"><input checked={allowMultiple} onChange={(event) => setAllowMultiple(event.target.checked)} type="checkbox" />Allow multiple selections</label><label><span className="label">Results visibility</span><select className="input" onChange={(event) => setResultsVisibility(event.target.value as typeof resultsVisibility)} value={resultsVisibility}><option value="after_vote">After response</option><option value="always">Always</option><option value="never">Never</option></select></label></div> : null}{data?.viewer.administrator ? <label><span className="label">Publish time (optional)</span><input className="input" min={new Date().toISOString().slice(0, 16)} onChange={(event) => setScheduledAt(event.target.value)} type="datetime-local" value={scheduledAt} /><span className="field-help">Scheduled posts are published by the server maintenance job; a missed run is safe to retry.</span></label> : null}<Button className="w-fit" disabled={busy || !title.trim() || !body.trim()} onClick={() => void createPost()} variant="ocean"><Send className="size-4" />Submit post</Button></div></Card>
        {data?.posts.map(({ post, comments, reactionCount, reacted, poll }) => <Card className="overflow-hidden" key={post.id}><div className={post.pinned ? "bg-ink p-6 text-white" : "p-6"}><div className="flex flex-wrap items-center gap-2"><Badge tone={statusTone(post.status)}>{post.status}</Badge>{post.pinned ? <Badge className="bg-sun text-ink ring-0"><Pin className="mr-1 size-3" />Pinned</Badge> : null}<span className="text-xs text-slate-500">{post.type.replace("_", " ")} · {formatDate(post.publishedAt)}</span></div><h2 className="mt-3 text-xl font-extrabold">{post.title}</h2><p className="mt-3 whitespace-pre-wrap leading-7 text-slate-600">{post.body}</p><p className="mt-4 text-xs text-slate-500">Posted by {post.authorName} · revision {post.revision}</p>{poll ? <PollCard poll={poll} busy={busy} onVote={(optionIds) => void vote(post.id, optionIds)} /> : null}</div><div className="flex flex-wrap items-center gap-4 border-t border-slate-100 px-6 py-4 text-sm"><Button disabled={busy || post.status !== "approved"} onClick={() => void react(post.id)} size="sm" variant={reacted ? "ocean" : "secondary"}><Heart className="size-4" />{reactionCount}</Button><span className="flex items-center gap-1.5 text-slate-500"><MessageCircle className="size-4" />{comments.length}</span></div>{comments.length > 0 ? <div className="space-y-2 border-t border-slate-100 px-6 py-4">{comments.map((item) => <div className="rounded-xl bg-slate-50 p-3 text-sm" key={item.id}><p className="font-bold">{item.authorName}</p><p className="mt-1 text-slate-600">{item.body}</p></div>)}</div> : null}{post.allowComments && post.status === "approved" ? <div className="flex gap-2 border-t border-slate-100 p-4"><input aria-label={`Comment on ${post.title}`} className="input" maxLength={1000} onChange={(event) => setComment((current) => ({ ...current, [post.id]: event.target.value }))} placeholder="Add a comment" value={comment[post.id] ?? ""} /><Button disabled={busy || !comment[post.id]?.trim()} onClick={() => void addComment(post.id)} size="sm" variant="secondary"><MessageCircle className="size-4" />Comment</Button></div> : null}</Card>)}
        {data?.posts.length === 0 ? <Card className="p-8 text-center text-sm text-slate-500">No approved posts are available for this account.</Card> : null}
      </div>
      <aside className="space-y-5">
        {data?.viewer.administrator ? <Card className="p-5"><div className="flex items-center gap-2"><ShieldCheck className="size-5 text-ocean-700" /><h2 className="font-extrabold">Moderation queue</h2></div><p className="mt-2 text-sm text-slate-500">{pending.length} pending post{pending.length === 1 ? "" : "s"} require review.</p><div className="mt-4 space-y-3">{pending.map(({ post }) => <div className="rounded-xl border border-slate-200 p-3" key={post.id}><p className="font-bold">{post.title}</p><p className="mt-1 line-clamp-2 text-sm text-slate-600">{post.body}</p><div className="mt-3 flex gap-2"><Button disabled={busy} onClick={() => void review(post.id, post.revision, "approve")} size="sm" variant="ocean"><Check className="size-4" />Approve</Button><Button disabled={busy} onClick={() => void review(post.id, post.revision, "reject")} size="sm" variant="ghost"><X className="size-4" />Reject</Button></div></div>)}</div></Card> : null}
        <Card className="p-5"><div className="flex items-center gap-2"><Bell className="size-5 text-ocean-700" /><h2 className="font-extrabold">Notification preferences</h2></div><p className="mt-2 text-sm text-slate-500">In-app and push preferences are stored per account. External previews remain neutral and never include child, medical, custody, incident, or pickup details.</p><Button className="mt-4 w-full" disabled={busy} onClick={() => void savePreferences(!data?.preferences.inAppEnabled)} variant="secondary">{data?.preferences.inAppEnabled ? "Pause in-app and push" : "Enable in-app and push"}</Button><Button className="mt-2 w-full" disabled={busy || notificationBusy || !data?.preferences.pushEnabled} onClick={() => void enablePush()} variant="ocean">{notificationBusy ? "Registering device…" : "Enable this device for push"}</Button><p className="mt-2 text-xs text-slate-500">Registration is user-initiated and account-scoped. Local emulators use simulated delivery only.</p></Card>
        {data?.viewer.administrator ? <Card className="p-5"><div className="flex items-center gap-2"><ShieldCheck className="size-5 text-ocean-700" /><h2 className="font-extrabold">Simulated delivery report</h2></div><p className="mt-2 text-sm text-slate-500">Authorized administrators can review recent job outcomes. Simulated provider acceptance is not physical device delivery.</p><div className="mt-4 space-y-2" aria-label="Simulated notification delivery jobs">{deliveryReport?.jobs.length ? deliveryReport.jobs.map((job) => <div className="rounded-xl border border-slate-200 p-3" key={job.id}><div className="flex items-center justify-between gap-2"><span className="text-sm font-bold">{job.category}</span><Badge tone={job.status === "completed" ? "success" : job.status === "uncertain" ? "warning" : "neutral"}>{job.status}</Badge></div><p className="mt-1 text-xs text-slate-500">{job.channels.join(", ")} · {job.recipientCount} recipients · {job.attempts} process attempt{job.attempts === 1 ? "" : "s"}</p></div>) : <p className="text-sm text-slate-500">No simulated delivery jobs are recorded yet.</p>}</div></Card> : null}
        {resources.length > 0 ? <Card className="p-5"><div className="flex items-center gap-2"><Link2 className="size-4 text-ocean-700" /><h2 className="font-extrabold">Resource library</h2></div><div className="mt-4 space-y-3">{resources.map((resource) => <div className="rounded-xl border border-slate-200 p-3" key={resource.id}><div className="flex items-center justify-between gap-2"><Badge tone="neutral">{resource.category}</Badge>{resource.pinned ? <Pin className="size-4 text-sun-700" /> : null}</div><p className="mt-2 font-bold">{resource.title}</p><p className="mt-1 text-sm text-slate-600">{resource.description}</p><a className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-ocean-700 underline" href={resource.externalUrl} rel="noreferrer" target="_blank">Open resource <Link2 className="size-3" /></a>{data?.viewer.administrator ? <Button className="mt-3" disabled={busy} onClick={() => void archiveResource(resource)} size="sm" variant="ghost">Archive</Button> : null}</div>)}</div></Card> : null}
        {data?.viewer.administrator ? <Card className="p-5"><div className="flex items-center gap-2"><Link2 className="size-4 text-ocean-700" /><h2 className="font-extrabold">Share a resource</h2></div><p className="mt-2 text-sm text-slate-500">Only validated external links are supported in this slice; attachments remain behind the protected-media boundary.</p><div className="mt-4 space-y-3"><input className="input" onChange={(event) => setResourceTitle(event.target.value)} placeholder="Resource title" value={resourceTitle} /><textarea className="input" onChange={(event) => setResourceDescription(event.target.value)} placeholder="Description" value={resourceDescription} /><input className="input" onChange={(event) => setResourceCategory(event.target.value)} placeholder="Category" value={resourceCategory} /><input className="input" onChange={(event) => setResourceUrl(event.target.value)} placeholder="https://example.org/resource" type="url" value={resourceUrl} /><Button className="w-full" disabled={busy || !resourceTitle.trim() || !resourceDescription.trim() || !resourceCategory.trim() || !resourceUrl.trim()} onClick={() => void saveResource()} variant="ocean">Publish resource</Button></div></Card> : null}
        {data?.viewer.administrator ? <Card className="p-5"><div className="flex items-center gap-2"><ThumbsUp className="size-4 text-ocean-700" /><h2 className="font-extrabold">Private photo processing</h2></div><p className="mt-2 text-sm text-slate-500">Images are quarantined, validated, metadata-stripped, compressed, and retained only when active photography consent is present.</p><div className="mt-4 space-y-3"><label><span className="label">Child with active photography consent</span><select className="input" onChange={(event) => setMediaChildId(event.target.value)} value={mediaChildId}><option value="">Choose a child</option>{data.viewer.authorizedChildren.map((child) => <option key={child.id} value={child.id}>{child.preferredName}</option>)}</select></label><label><span className="label">Image</span><input accept="image/jpeg,image/png,image/webp" className="input" onChange={(event) => setMediaFile(event.target.files?.[0] ?? null)} type="file" /></label><Button className="w-full" disabled={busy || !mediaChildId || !mediaFile || !data.posts.some(({ post }) => post.status === "approved")} onClick={() => void uploadMedia()} variant="ocean">Process private image</Button></div></Card> : null}
      </aside>
    </div>
  </div>;
}
