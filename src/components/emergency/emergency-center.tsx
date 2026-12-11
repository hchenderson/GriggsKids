"use client";

import {
  emergencyKinds,
  type EmergencyChildStatus,
  type EmergencyKind,
  type EmergencyStaffStatus,
  type EmergencyStatus
} from "@griggs-kids/domain";
import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, onSnapshot, query, where, type DocumentData } from "firebase/firestore";
import { CheckCircle2, ClipboardCheck, Radio, ShieldAlert, UsersRound } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, getFirebaseServices, isFirebaseConfigured } from "@/lib/firebase/client";
import { activateEmergencyCommand, reconcileEmergencySubjectCommand, recordEmergencyHeadcountCommand, updateEmergencyCommand } from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

type MembershipView = { userId: string; roles: string[]; additionalPermissions: string[]; assignedClassroomIds: string[] };
type ServiceOption = { id: string; name: string; status: string };
type EmergencyView = { id: string; serviceName: string; kind: EmergencyKind; instructions: string; status: EmergencyStatus; revision: number; childCount: number; staffCount: number; snapshotLabel: string; synthetic?: boolean };
type ChildSubject = { id: string; classroomId: string; name: string; status: EmergencyChildStatus; revision: number; synthetic?: boolean };
type StaffSubject = { id: string; userId: string; classroomId: string; status: EmergencyStaffStatus; revision: number; synthetic?: boolean };
type HeadcountView = { classroomId: string; childCount: number; staffCount: number; expectedChildCount: number; expectedStaffCount: number; revision: number };

const kindLabels: Record<EmergencyKind, string> = { evacuation: "Evacuation", shelter_in_place: "Shelter in place", lockdown: "Lockdown", medical: "Medical emergency", other: "Other" };
const childStatusLabels: Record<EmergencyChildStatus, string> = { unreconciled: "Unreconciled", accounted: "Accounted for", unaccounted: "Unaccounted for", evacuated: "Evacuated" };
const staffStatusLabels: Record<EmergencyStaffStatus, string> = { unconfirmed: "Unconfirmed", present: "Present", unaccounted: "Unaccounted for", evacuated: "Evacuated" };

const syntheticEmergency: EmergencyView = { id: "3038dad0-7b55-41b0-adc5-81f654c7b083", serviceName: "Synthetic Sunday Service", kind: "evacuation", instructions: "Move to the documented outdoor assembly area and reconcile every person.", status: "active", revision: 1, childCount: 2, staffCount: 2, snapshotLabel: "Snapshot 10:02 AM · synthetic", synthetic: true };
const syntheticChildren: ChildSubject[] = [
  { id: "synthetic-child-a", classroomId: "synthetic-room", name: "Synthetic Child A", status: "accounted", revision: 2, synthetic: true },
  { id: "synthetic-child-b", classroomId: "synthetic-room", name: "Synthetic Child B", status: "unreconciled", revision: 1, synthetic: true }
];
const syntheticStaff: StaffSubject[] = [{ id: "synthetic-room--synthetic-teacher", userId: "synthetic-teacher", classroomId: "synthetic-room", status: "unconfirmed", revision: 1, synthetic: true }];

function timestampLabel(value: unknown): string {
  const date = (value as { toDate?: () => Date } | null)?.toDate?.();
  return date ? `Snapshot ${date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "Snapshot pending";
}
function parseEmergency(id: string, data: DocumentData): EmergencyView | null {
  if (!emergencyKinds.includes(data.kind as EmergencyKind) || !["active", "reconciliation_pending", "resolved"].includes(String(data.status)) || typeof data.revision !== "number") return null;
  return { id, serviceName: String(data.serviceNameSnapshot ?? data.serviceInstanceId ?? "Service"), kind: data.kind as EmergencyKind, instructions: String(data.instructions ?? "Follow the approved emergency procedure."), status: data.status as EmergencyStatus, revision: data.revision, childCount: Number(data.childCountSnapshot ?? 0), staffCount: Number(data.staffCountSnapshot ?? 0), snapshotLabel: timestampLabel(data.snapshotAt) };
}

export function EmergencyCenter() {
  const configuredOrganizationId = getConfiguredOrganizationId();
  const liveConfigured = isFirebaseConfigured() && Boolean(configuredOrganizationId);
  const organizationId = configuredOrganizationId ?? "demo-griggs";
  const [source, setSource] = useState<"preview" | "live">("preview");
  const [membership, setMembership] = useState<MembershipView | null>(null);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [emergencies, setEmergencies] = useState<EmergencyView[]>([]);
  const [children, setChildren] = useState<ChildSubject[]>([]);
  const [staff, setStaff] = useState<StaffSubject[]>([]);
  const [headcounts, setHeadcounts] = useState<HeadcountView[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [kind, setKind] = useState<EmergencyKind>("evacuation");
  const [instructions, setInstructions] = useState("Follow the approved emergency procedure and reconcile every person.");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [headcountRoom, setHeadcountRoom] = useState("");
  const [childCount, setChildCount] = useState(0);
  const [staffCount, setStaffCount] = useState(0);
  const [resolutionSummary, setResolutionSummary] = useState("");
  const [offlineRecordsUsed, setOfflineRecordsUsed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pendingCommands = useRef(new Map<string, string>());

  useEffect(() => {
    if (!liveConfigured || !configuredOrganizationId) {
      setServices([{ id: "synthetic-service", name: "Synthetic Sunday Service", status: "open" }]);
      setEmergencies([syntheticEmergency]); setChildren(syntheticChildren); setStaff(syntheticStaff);
      setHeadcounts([{ classroomId: "synthetic-room", childCount: 1, staffCount: 0, expectedChildCount: 2, expectedStaffCount: 1, revision: 1 }]);
      setServiceId("synthetic-service"); setHeadcountRoom("synthetic-room"); setLoading(false); return;
    }
    const { auth, db } = getFirebaseServices(); const unsubscribers: Array<() => void> = [];
    const stopAuth = onAuthStateChanged(auth, (user) => {
      unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
      if (!user) { setError("Sign in to access emergency operations."); setLoading(false); return; }
      unsubscribers.push(
        onSnapshot(doc(db, "organizations", configuredOrganizationId, "members", user.uid), (snapshot) => {
          const data = snapshot.data(); if (!snapshot.exists() || data?.status !== "active") { setError("Active organization membership is required."); setLoading(false); return; }
          setMembership({ userId: user.uid, roles: Array.isArray(data.roles) ? data.roles.map(String) : [], additionalPermissions: Array.isArray(data.additionalPermissions) ? data.additionalPermissions.map(String) : [], assignedClassroomIds: Array.isArray(data.assignedClassroomIds) ? data.assignedClassroomIds.map(String) : [] }); setSource("live"); setLoading(false);
        }),
        onSnapshot(collection(db, "organizations", configuredOrganizationId, "serviceInstances"), (snapshot) => { const next = snapshot.docs.map((item) => ({ id: item.id, name: String(item.get("name") ?? item.id), status: String(item.get("status") ?? "unknown") })); setServices(next); setServiceId((current) => current || next.find((item) => item.status === "open")?.id || next[0]?.id || ""); }),
        onSnapshot(collection(db, "organizations", configuredOrganizationId, "emergencies"), (snapshot) => setEmergencies(snapshot.docs.map((item) => parseEmergency(item.id, item.data())).filter((item): item is EmergencyView => item !== null).sort((left, right) => Number(left.status === "resolved") - Number(right.status === "resolved"))))
      );
    });
    return () => { unsubscribers.forEach((unsubscribe) => unsubscribe()); stopAuth(); };
  }, [configuredOrganizationId, liveConfigured]);

  const activeEmergency = emergencies.find((item) => item.status !== "resolved") ?? null;
  const elevated = Boolean(membership?.roles.some((role) => role === "organization_owner" || role === "ministry_admin"));
  const fullEmergencyRead = Boolean(elevated || membership?.additionalPermissions.includes("emergency.read"));
  const canActivate = elevated;
  const canManage = elevated;
  const canReconcile = Boolean(elevated || membership?.roles.some((role) => role === "teacher" || role === "volunteer") || membership?.additionalPermissions.includes("emergency.reconcile"));
  const roomIds = useMemo(() => Array.from(new Set([...children.map((item) => item.classroomId), ...(membership?.assignedClassroomIds ?? [])])), [children, membership]);

  useEffect(() => {
    if (source !== "live" || !configuredOrganizationId || !activeEmergency || !membership) return;
    const { db } = getFirebaseServices();
    const classroomScopes: Array<string | null> = fullEmergencyRead ? [null] : membership.assignedClassroomIds;
    if (classroomScopes.length === 0) { setChildren([]); setStaff([]); setHeadcounts([]); return; }
    const base = ["organizations", configuredOrganizationId, "emergencies", activeEmergency.id] as const;
    const childGroups = new Map<string, ChildSubject[]>();
    const staffGroups = new Map<string, StaffSubject[]>();
    const headcountGroups = new Map<string, HeadcountView[]>();
    const stops: Array<() => void> = [];
    for (const classroomId of classroomScopes) {
      const key = classroomId ?? "all";
      const constraints = classroomId ? [where("classroomId", "==", classroomId)] : [];
      stops.push(
        onSnapshot(query(collection(db, ...base, "children"), ...constraints), (snapshot) => {
          childGroups.set(key, snapshot.docs.map((item) => ({ id: item.id, classroomId: String(item.get("classroomId")), name: String(item.get("childDisplayNameSnapshot") ?? "Child"), status: item.get("status") as EmergencyChildStatus, revision: Number(item.get("revision")) })));
          setChildren(Array.from(childGroups.values()).flat());
        }),
        onSnapshot(query(collection(db, ...base, "staff"), ...constraints), (snapshot) => {
          staffGroups.set(key, snapshot.docs.map((item) => ({ id: item.id, userId: String(item.get("userId")), classroomId: String(item.get("classroomId")), status: item.get("status") as EmergencyStaffStatus, revision: Number(item.get("revision")) })));
          setStaff(Array.from(staffGroups.values()).flat());
        }),
        onSnapshot(query(collection(db, ...base, "headcounts"), ...constraints), (snapshot) => {
          headcountGroups.set(key, snapshot.docs.map((item) => ({ classroomId: item.id, childCount: Number(item.get("childCount")), staffCount: Number(item.get("staffCount")), expectedChildCount: Number(item.get("expectedChildCount")), expectedStaffCount: Number(item.get("expectedStaffCount")), revision: Number(item.get("revision")) })));
          setHeadcounts(Array.from(headcountGroups.values()).flat());
        })
      );
    }
    return () => stops.forEach((stop) => stop());
  }, [activeEmergency, configuredOrganizationId, fullEmergencyRead, membership, source]);

  useEffect(() => { setHeadcountRoom((current) => roomIds.includes(current) ? current : roomIds[0] ?? ""); }, [roomIds]);
  const enabled = source === "live";
  async function activate() { if (!enabled || !serviceId || instructions.trim().length < 10) return; setBusy("activate"); setError(null); const signature = `emergency-activate:${serviceId}`; const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID(); pendingCommands.current.set(signature, idempotencyKey); try { const outcome = await executeWithOutcomeRecovery({ organizationId, command: "activate_emergency", idempotencyKey, execute: (key) => activateEmergencyCommand({ organizationId, serviceInstanceId: serviceId, kind, instructions: instructions.trim(), idempotencyKey: key }) }); if (outcome.status === "unknown") { setError("Emergency activation outcome is unknown. Review active emergency records before retrying with the same operation identifier."); return; } if (outcome.status === "rejected") throw outcome.error; pendingCommands.current.delete(signature); setMessage("Emergency mode activated from the authoritative physical-attendance snapshot."); } catch { setError("Emergency mode was not activated. Confirm an open service and administrator access."); } finally { setBusy(null); } }
  async function reconcile(subject: ChildSubject | StaffSubject, subjectType: "child" | "staff", status: "accounted" | "unaccounted" | "evacuated" | "present") { if (!enabled || !activeEmergency || subject.synthetic) return; const note = notes[subject.id]?.trim(); if (!note || note.length < 3) { setError("Add a brief reconciliation note."); return; } setBusy(subject.id); const signature = `emergency-subject:${activeEmergency.id}:${subject.id}:${subject.revision}:${status}`; const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID(); pendingCommands.current.set(signature, idempotencyKey); try { const outcome = await executeWithOutcomeRecovery({ organizationId, emergencyId: activeEmergency.id, command: "reconcile_subject", idempotencyKey, execute: (key) => reconcileEmergencySubjectCommand({ organizationId, emergencyId: activeEmergency.id, subjectType, subjectId: subjectType === "child" ? subject.id : (subject as StaffSubject).userId, classroomId: subject.classroomId, expectedRevision: subject.revision, status: status as never, note, idempotencyKey: key }) }); if (outcome.status === "unknown") { setError("Emergency reconciliation outcome is unknown. Review the subject before retrying with the same operation identifier."); return; } if (outcome.status === "rejected") throw outcome.error; pendingCommands.current.delete(signature); setNotes((current) => ({ ...current, [subject.id]: "" })); setMessage("Reconciliation recorded with server time and audit history."); } catch { setError("The roster changed or this room is not assigned to you. Refresh before retrying."); } finally { setBusy(null); } }
  async function submitHeadcount() { if (!enabled || !activeEmergency || !headcountRoom) return; const current = headcounts.find((item) => item.classroomId === headcountRoom); setBusy("headcount"); const signature = `emergency-headcount:${activeEmergency.id}:${headcountRoom}:${current?.revision ?? 0}`; const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID(); pendingCommands.current.set(signature, idempotencyKey); try { const outcome = await executeWithOutcomeRecovery({ organizationId, emergencyId: activeEmergency.id, command: "record_headcount", idempotencyKey, execute: (key) => recordEmergencyHeadcountCommand({ organizationId, emergencyId: activeEmergency.id, classroomId: headcountRoom, expectedRevision: current?.revision ?? 0, childCount, staffCount, note: "Live emergency headcount observation.", idempotencyKey: key }) }); if (outcome.status === "unknown") { setError("Emergency headcount outcome is unknown. Review the room record before retrying with the same operation identifier."); return; } if (outcome.status === "rejected") throw outcome.error; pendingCommands.current.delete(signature); setMessage("Headcount recorded; snapshot expectations remain visible for reconciliation."); } catch { setError("The headcount changed or this room is not assigned to you."); } finally { setBusy(null); } }
  async function closeEmergency(action: "resolve" | "complete_offline_reconciliation") { if (!enabled || !activeEmergency || resolutionSummary.trim().length < 10) { setError("Add a resolution or reconciliation summary."); return; } setBusy("resolve"); const signature = `emergency-update:${activeEmergency.id}:${activeEmergency.revision}:${action}`; const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID(); pendingCommands.current.set(signature, idempotencyKey); try { const outcome = await executeWithOutcomeRecovery({ organizationId, emergencyId: activeEmergency.id, command: "update_emergency", idempotencyKey, execute: (key) => action === "resolve" ? updateEmergencyCommand({ organizationId, emergencyId: activeEmergency.id, expectedRevision: activeEmergency.revision, action, offlineRecordsUsed, summary: resolutionSummary.trim(), idempotencyKey: key }) : updateEmergencyCommand({ organizationId, emergencyId: activeEmergency.id, expectedRevision: activeEmergency.revision, action, summary: resolutionSummary.trim(), idempotencyKey: key }) }); if (outcome.status === "unknown") { setError("Emergency resolution outcome is unknown. Do not repeat the operation until the emergency record is reviewed."); return; } if (outcome.status === "rejected") throw outcome.error; pendingCommands.current.delete(signature); setMessage(action === "resolve" && offlineRecordsUsed ? "Live reconciliation complete; independent offline-record review is pending." : "Emergency reconciliation is resolved."); } catch { setError("Unreconciled people remain, the revision changed, or independent review is invalid."); } finally { setBusy(null); } }

  if (loading) return <Card className="p-6 text-sm text-slate-600">Loading emergency operations…</Card>;
  const unresolvedChildren = children.filter((item) => ["unreconciled", "unaccounted"].includes(item.status)).length;
  const unresolvedStaff = staff.filter((item) => ["unconfirmed", "unaccounted"].includes(item.status)).length;
  return <div className="space-y-5">
    <Card className="border-coral-200 bg-coral-50 p-5 shadow-none"><div className="flex items-start gap-3"><ShieldAlert aria-hidden="true" className="mt-0.5 size-6 text-coral-700" /><div><h2 className="font-extrabold text-coral-900">Safety first · live authority only</h2><p className="mt-1 text-sm leading-6 text-coral-800">The roster snapshot includes only children recorded as physically present. Pre-check-ins are excluded. Printed rosters and two-person paper logs remain the offline contingency.</p></div></div></Card>
    {source === "preview" ? <Card className="border-amber-200 bg-amber-50 p-4 shadow-none"><p className="font-bold text-amber-900">Synthetic preview · actions disabled</p><p className="mt-1 text-sm text-amber-800">No emergency, attendance, or notification record will be created.</p></Card> : null}
    {message ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800" role="status">{message}</div> : null}{error ? <div className="rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm font-semibold text-coral-800" role="alert">{error}</div> : null}
    {!activeEmergency && (canActivate || source === "preview") ? <Card className="p-5 sm:p-6"><h2 className="text-lg font-extrabold">Activate emergency mode</h2><div className="mt-4 grid gap-4 md:grid-cols-2"><label className="grid gap-2 text-sm font-bold">Open service<select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3" value={serviceId} onChange={(event) => setServiceId(event.target.value)}>{services.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.status}</option>)}</select></label><label className="grid gap-2 text-sm font-bold">Emergency type<select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3" value={kind} onChange={(event) => setKind(event.target.value as EmergencyKind)}>{emergencyKinds.map((item) => <option key={item} value={item}>{kindLabels[item]}</option>)}</select></label></div><label className="mt-4 grid gap-2 text-sm font-bold">Immediate instructions<textarea className="min-h-24 rounded-xl border border-slate-200 px-3 py-2" value={instructions} onChange={(event) => setInstructions(event.target.value)} /></label><Button className="mt-4" disabled={!enabled || busy === "activate"} onClick={activate} variant="primary"><Radio className="size-4" /> Activate from live attendance</Button></Card> : null}
    {activeEmergency ? <><Card className="border-coral-300 p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-coral-700">{kindLabels[activeEmergency.kind]} · {activeEmergency.serviceName}</p><h2 className="mt-1 text-2xl font-extrabold">Emergency mode active</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">{activeEmergency.instructions}</p></div><Badge tone={activeEmergency.status === "reconciliation_pending" ? "warning" : "danger"}>{activeEmergency.status === "reconciliation_pending" ? "Offline review pending" : "Active"}</Badge></div><div className="mt-5 grid gap-3 sm:grid-cols-4"><div className="rounded-xl bg-slate-50 p-3"><span className="text-xs text-slate-500">Snapshot children</span><strong className="block text-xl">{activeEmergency.childCount}</strong></div><div className="rounded-xl bg-slate-50 p-3"><span className="text-xs text-slate-500">Expected staff</span><strong className="block text-xl">{activeEmergency.staffCount}</strong></div><div className="rounded-xl bg-coral-50 p-3"><span className="text-xs text-coral-700">Children unresolved</span><strong className="block text-xl text-coral-900">{unresolvedChildren}</strong></div><div className="rounded-xl bg-coral-50 p-3"><span className="text-xs text-coral-700">Staff unresolved</span><strong className="block text-xl text-coral-900">{unresolvedStaff}</strong></div></div><p className="mt-4 text-xs font-semibold text-slate-500">{activeEmergency.snapshotLabel}. Cached or printed information must be treated as stale and visibly timestamped.</p></Card>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_23rem]"><section aria-labelledby="emergency-roster"><h2 className="text-xl font-extrabold" id="emergency-roster">Child reconciliation</h2><div className="mt-3 space-y-3">{children.map((item) => <Card className="p-4" key={item.id}><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{item.classroomId}</p><h3 className="mt-1 font-extrabold">{item.name}</h3></div><Badge tone={item.status === "unaccounted" ? "danger" : item.status === "unreconciled" ? "warning" : "success"}>{childStatusLabels[item.status]}</Badge></div>{canReconcile || source === "preview" ? <><input aria-label={`Reconciliation note for ${item.name}`} className="mt-3 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" placeholder="Visual confirmation or search note" value={notes[item.id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} /><div className="mt-3 flex flex-wrap gap-2"><Button disabled={!enabled || busy === item.id} onClick={() => reconcile(item, "child", "accounted")} size="sm" variant="ocean">Accounted</Button><Button disabled={!enabled || busy === item.id} onClick={() => reconcile(item, "child", "evacuated")} size="sm" variant="secondary">Evacuated</Button><Button disabled={!enabled || busy === item.id} onClick={() => reconcile(item, "child", "unaccounted")} size="sm" variant="primary">Unaccounted</Button></div></> : null}</Card>)}</div></section>
    <aside className="space-y-4"><Card className="p-4"><h2 className="flex items-center gap-2 font-extrabold"><UsersRound className="size-4" /> Expected staff</h2><div className="mt-3 space-y-3">{staff.map((item) => <div className="border-t border-slate-100 pt-3 first:border-0 first:pt-0" key={item.id}><div className="flex justify-between gap-2 text-sm"><span className="font-bold">{item.userId.slice(0, 12)}</span><span>{staffStatusLabels[item.status]}</span></div><input aria-label={`Staff reconciliation note for ${item.userId}`} className="mt-2 min-h-10 w-full rounded-lg border border-slate-200 px-2 text-sm" placeholder="Confirmation note" value={notes[item.id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} /><div className="mt-2 flex gap-2"><Button disabled={!enabled} onClick={() => reconcile(item, "staff", "present")} size="sm" variant="secondary">Present</Button><Button disabled={!enabled} onClick={() => reconcile(item, "staff", "evacuated")} size="sm" variant="ocean">Evacuated</Button></div></div>)}</div></Card>
    <Card className="p-4"><h2 className="flex items-center gap-2 font-extrabold"><ClipboardCheck className="size-4" /> Room headcount</h2><label className="mt-3 grid gap-1 text-sm font-bold">Classroom<select className="min-h-10 rounded-lg border border-slate-200 px-2" value={headcountRoom} onChange={(event) => setHeadcountRoom(event.target.value)}>{roomIds.map((roomId) => <option key={roomId}>{roomId}</option>)}</select></label><div className="mt-3 grid grid-cols-2 gap-2"><label className="grid gap-1 text-sm font-bold">Children<input className="min-h-10 rounded-lg border border-slate-200 px-2" min={0} type="number" value={childCount} onChange={(event) => setChildCount(Number(event.target.value))} /></label><label className="grid gap-1 text-sm font-bold">Staff<input className="min-h-10 rounded-lg border border-slate-200 px-2" min={0} type="number" value={staffCount} onChange={(event) => setStaffCount(Number(event.target.value))} /></label></div>{headcounts.find((item) => item.classroomId === headcountRoom) ? <p className="mt-2 text-xs text-slate-600">Latest: {headcounts.find((item) => item.classroomId === headcountRoom)?.childCount}/{headcounts.find((item) => item.classroomId === headcountRoom)?.expectedChildCount} children · {headcounts.find((item) => item.classroomId === headcountRoom)?.staffCount}/{headcounts.find((item) => item.classroomId === headcountRoom)?.expectedStaffCount} staff</p> : null}<Button className="mt-3 w-full" disabled={!enabled || busy === "headcount"} onClick={submitHeadcount} size="sm" variant="secondary">Record headcount</Button></Card></aside></div>
    {(canManage || source === "preview") ? <Card className="p-5"><h2 className="font-extrabold">Administrative resolution</h2><p className="mt-1 text-sm text-slate-600">Every snapshotted child and expected staff record must be reconciled first.</p><label className="mt-4 grid gap-2 text-sm font-bold">Resolution or reconciliation summary<textarea className="min-h-24 rounded-xl border border-slate-200 px-3 py-2" value={resolutionSummary} onChange={(event) => setResolutionSummary(event.target.value)} /></label>{activeEmergency.status === "active" ? <><label className="mt-3 flex items-start gap-2 text-sm"><input className="mt-1" checked={offlineRecordsUsed} onChange={(event) => setOfflineRecordsUsed(event.target.checked)} type="checkbox" /><span><strong className="block">Paper or offline records were used</strong>Requires a second active administrator to sign in and complete reconciliation.</span></label><Button className="mt-4" disabled={!enabled || busy === "resolve"} onClick={() => closeEmergency("resolve")} variant="primary"><CheckCircle2 className="size-4" /> {offlineRecordsUsed ? "Submit for offline review" : "Resolve emergency"}</Button></> : <><p className="mt-3 text-sm font-semibold text-slate-700">A different active organization administrator must sign in and perform this review. Naming another account is not sufficient.</p><Button className="mt-4" disabled={!enabled || busy === "resolve"} onClick={() => closeEmergency("complete_offline_reconciliation")} variant="primary">Complete independent reconciliation</Button></>}</Card> : null}
    <Card className="border-amber-200 bg-amber-50 p-4 shadow-none"><p className="font-bold text-amber-900">Parent broadcast is not simulated</p><p className="mt-1 text-sm leading-6 text-amber-800">Emergency notification fan-out and delivery tracking are not yet implemented. Use the approved church emergency communication procedure until genuine backend delivery is verified.</p></Card></> : null}
  </div>;
}
