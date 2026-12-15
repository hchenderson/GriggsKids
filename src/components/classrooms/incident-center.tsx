"use client";

import {
  incidentCategories,
  incidentSeverities,
  type IncidentCategory,
  type IncidentSeverity,
  type IncidentStatus,
  type ParentNotificationStatus
} from "@griggs-kids/domain";
import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, onSnapshot, query, where, type DocumentData } from "firebase/firestore";
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ClipboardPenLine,
  FileWarning,
  History,
  ShieldAlert
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  getConfiguredOrganizationId,
  getFirebaseServices,
  isFirebaseConfigured
} from "@/lib/firebase/client";
import { createIncidentCommand, getAuthorizedClassroomsCommand, getClassroomRosterCommand, updateIncidentCommand } from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

type MembershipView = {
  roles: string[];
  additionalPermissions: string[];
  assignedClassroomIds: string[];
};
type ServiceOption = { id: string; name: string; status: string };
type ClassroomOption = { id: string; name: string };
type AttendanceOption = { childId: string; state: string };
type IncidentView = {
  id: string;
  serviceInstanceId: string;
  classroomName: string;
  childName: string | null;
  category: IncidentCategory;
  severity: IncidentSeverity;
  description: string;
  actionsTaken: string;
  followUpRequired: string | null;
  status: IncidentStatus;
  revision: number;
  reviewedAt: unknown | null;
  parentNotificationStatus: ParentNotificationStatus;
  occurredAtLabel: string;
  synthetic?: boolean;
};

const categoryLabels: Record<IncidentCategory, string> = {
  injury: "Injury",
  illness: "Illness",
  medical: "Medical concern",
  behavior: "Behavior",
  safety: "Safety",
  custody_pickup: "Custody or pickup",
  other: "Other"
};
const severityLabels: Record<IncidentSeverity, string> = {
  minor: "Minor",
  moderate: "Moderate",
  serious: "Serious",
  critical: "Critical"
};
const statusLabels: Record<IncidentStatus, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  follow_up: "Follow-up required",
  resolved: "Resolved"
};
const notificationLabels: Record<ParentNotificationStatus, string> = {
  pending_decision: "Decision pending",
  pending: "Parent notice required",
  notified: "Parent notified",
  not_required: "Notice not required",
  no_authorized_recipient: "No authorized in-app recipient"
};

const syntheticService: ServiceOption = {
  id: "synthetic-service",
  name: "Synthetic Sunday Service",
  status: "open"
};
const syntheticClassroom: ClassroomOption = {
  id: "synthetic-room",
  name: "Preschool · Room 108"
};
const syntheticAttendance: AttendanceOption = { childId: "synthetic-child", state: "present" };
const syntheticIncident: IncidentView = {
  id: "3038dad0-7b55-41b0-adc5-81f654c7b083",
  serviceInstanceId: syntheticService.id,
  classroomName: syntheticClassroom.name,
  childName: "Synthetic Child",
  category: "injury",
  severity: "moderate",
  description: "Synthetic example only. A child tripped near the activity table.",
  actionsTaken: "Synthetic teacher followed the documented classroom response procedure.",
  followUpRequired: "Administrator review and guardian follow-up are required.",
  status: "submitted",
  revision: 1,
  reviewedAt: null,
  parentNotificationStatus: "pending",
  occurredAtLabel: "Today, 9:45 AM",
  synthetic: true
};

function initialLocalDateTime(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function timestampLabel(value: unknown): string {
  const date = (value as { toDate?: () => Date } | null)?.toDate?.();
  return date ? date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Pending";
}

function parseIncident(id: string, data: DocumentData): IncidentView | null {
  if (
    !incidentCategories.includes(data.category as IncidentCategory) ||
    !incidentSeverities.includes(data.severity as IncidentSeverity) ||
    !["submitted", "under_review", "follow_up", "resolved"].includes(String(data.status)) ||
    !["pending_decision", "pending", "notified", "not_required", "no_authorized_recipient"].includes(
      String(data.parentNotificationStatus)
    ) ||
    typeof data.revision !== "number"
  ) {
    return null;
  }
  return {
    id,
    serviceInstanceId: String(data.serviceInstanceId ?? "unknown"),
    classroomName: String(data.classroomNameSnapshot ?? "Classroom"),
    childName:
      typeof data.childDisplayNameSnapshot === "string" ? data.childDisplayNameSnapshot : null,
    category: data.category as IncidentCategory,
    severity: data.severity as IncidentSeverity,
    description: String(data.description ?? "No description recorded."),
    actionsTaken: String(data.actionsTaken ?? "No response recorded."),
    followUpRequired:
      typeof data.followUpRequired === "string" ? data.followUpRequired : null,
    status: data.status as IncidentStatus,
    revision: data.revision,
    reviewedAt: data.reviewedAt ?? null,
    parentNotificationStatus: data.parentNotificationStatus as ParentNotificationStatus,
    occurredAtLabel: timestampLabel(data.occurredAt)
  };
}

function statusTone(status: IncidentStatus): "warning" | "info" | "danger" | "success" {
  if (status === "resolved") return "success";
  if (status === "follow_up") return "danger";
  if (status === "under_review") return "info";
  return "warning";
}

export function IncidentCenter() {
  const configuredOrganizationId = getConfiguredOrganizationId();
  const liveConfigured = isFirebaseConfigured() && Boolean(configuredOrganizationId);
  const organizationId = configuredOrganizationId ?? "demo-griggs";
  const [source, setSource] = useState<"preview" | "live">("preview");
  const [membership, setMembership] = useState<MembershipView | null>(null);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([]);
  const [attendance, setAttendance] = useState<AttendanceOption[]>([]);
  const [childNames, setChildNames] = useState<Record<string, string>>({});
  const [incidents, setIncidents] = useState<IncidentView[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [classroomId, setClassroomId] = useState("");
  const [childId, setChildId] = useState("");
  const [occurredAt, setOccurredAt] = useState(initialLocalDateTime);
  const [category, setCategory] = useState<IncidentCategory>("injury");
  const [severity, setSeverity] = useState<IncidentSeverity>("minor");
  const [description, setDescription] = useState("");
  const [actionsTaken, setActionsTaken] = useState("");
  const [followUpRequired, setFollowUpRequired] = useState("");
  const [parentNotificationRecommended, setParentNotificationRecommended] = useState(true);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [amendmentActions, setAmendmentActions] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!liveConfigured || !configuredOrganizationId) {
      setServices([syntheticService]);
      setClassrooms([syntheticClassroom]);
      setAttendance([syntheticAttendance]);
      setChildNames({ "synthetic-child": "Synthetic Child" });
      setIncidents([syntheticIncident]);
      setServiceId(syntheticService.id);
      setClassroomId(syntheticClassroom.id);
      setChildId(syntheticAttendance.childId);
      setLoading(false);
      return;
    }

    const { auth, db } = getFirebaseServices();
    const unsubscribers: Array<() => void> = [];
    const stopAuth = onAuthStateChanged(auth, (user) => {
      unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
      if (!user) {
        setError("Sign in to access incident operations.");
        setLoading(false);
        return;
      }
      unsubscribers.push(
        onSnapshot(
          doc(db, "organizations", configuredOrganizationId, "members", user.uid),
          (snapshot) => {
            const data = snapshot.data();
            if (!snapshot.exists() || data?.status !== "active") {
              setError("Active organization membership is required.");
              setLoading(false);
              return;
            }
            setMembership({
              roles: Array.isArray(data.roles) ? data.roles.map(String) : [],
              additionalPermissions: Array.isArray(data.additionalPermissions)
                ? data.additionalPermissions.map(String)
                : [],
              assignedClassroomIds: Array.isArray(data.assignedClassroomIds)
                ? data.assignedClassroomIds.map(String)
                : []
            });
            setSource("live");
            setLoading(false);
          },
          () => {
            setError("Membership is unavailable or has been revoked.");
            setLoading(false);
          }
        ),
        onSnapshot(
          collection(db, "organizations", configuredOrganizationId, "serviceInstances"),
          (snapshot) => {
            const next = snapshot.docs.map((item) => ({
              id: item.id,
              name: String(item.get("name") ?? item.id),
              status: String(item.get("status") ?? "unknown")
            }));
            setServices(next);
            setServiceId((current) => current || next[0]?.id || "");
          }
        ),
        (() => {
          void getAuthorizedClassroomsCommand({ organizationId: configuredOrganizationId })
            .then(({ classrooms }) => setClassrooms(classrooms))
            .catch(() => setError("Classroom configuration is unavailable."));
          return () => undefined;
        })()
      );
    });
    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      stopAuth();
    };
  }, [configuredOrganizationId, liveConfigured]);

  const elevated = Boolean(
    membership?.roles.some((role) => role === "organization_owner" || role === "ministry_admin")
  );
  const canCreate = Boolean(
    elevated ||
      membership?.roles.some((role) => role === "teacher" || role === "volunteer") ||
      membership?.additionalPermissions.includes("incidents.create")
  );
  const canManage = Boolean(elevated || membership?.additionalPermissions.includes("incidents.manage"));
  const canRead = Boolean(canManage || membership?.additionalPermissions.includes("incidents.read"));
  const availableClassrooms = useMemo(
    () =>
      !membership || elevated
        ? classrooms
        : classrooms.filter((room) => membership.assignedClassroomIds.includes(room.id)),
    [classrooms, elevated, membership]
  );

  useEffect(() => {
    setClassroomId((current) =>
      availableClassrooms.some((room) => room.id === current)
        ? current
        : availableClassrooms[0]?.id ?? ""
    );
  }, [availableClassrooms]);

  useEffect(() => {
    if (source !== "live" || !configuredOrganizationId || !serviceId || !classroomId || !canCreate) {
      return;
    }
    const { db } = getFirebaseServices();
    const stopAttendance = onSnapshot(
      query(
        collection(
          db,
          "organizations",
          configuredOrganizationId,
          "serviceInstances",
          serviceId,
          "attendance"
        ),
        where("classroomId", "==", classroomId)
      ),
      (snapshot) =>
        setAttendance(
          snapshot.docs.flatMap((item) =>
            item.get("presentAt") || ["present", "pickup_requested"].includes(String(item.get("state")))
              ? [{ childId: item.id, state: String(item.get("state")) }]
              : []
          )
        ),
      () => setError("The authoritative classroom roster is unavailable for this account.")
    );
    return () => {
      stopAttendance();
    };
  }, [canCreate, classroomId, configuredOrganizationId, serviceId, source]);

  useEffect(() => {
    if (source !== "live" || !configuredOrganizationId || !serviceId || !classroomId || !canCreate) return;
    let cancelled = false;
    void getClassroomRosterCommand({ organizationId: configuredOrganizationId, serviceInstanceId: serviceId, classroomId })
      .then((projection) => {
        if (!cancelled) setChildNames(Object.fromEntries(projection.rows.map((row) => [row.childId, row.preferredName])));
      })
      .catch(() => { if (!cancelled) setError("The authorized roster projection is unavailable."); });
    return () => { cancelled = true; };
  }, [canCreate, classroomId, configuredOrganizationId, serviceId, source]);

  useEffect(() => {
    if (source !== "live" || !configuredOrganizationId || !canRead) return;
    const { db } = getFirebaseServices();
    return onSnapshot(
      collection(db, "organizations", configuredOrganizationId, "incidents"),
      (snapshot) =>
        setIncidents(
          snapshot.docs
            .map((item) => parseIncident(item.id, item.data()))
            .filter((item): item is IncidentView => item !== null)
            .sort((left, right) => Number(left.status === "resolved") - Number(right.status === "resolved"))
        ),
      () => setError("Restricted incident records are unavailable for this account.")
    );
  }, [canRead, configuredOrganizationId, source]);

  const enabled = source === "live";

  async function submitIncident() {
    setError(null);
    setMessage(null);
    if (!enabled || !serviceId || !classroomId) return;
    if (description.trim().length < 10 || actionsTaken.trim().length < 3) {
      setError("Add a specific description and the actions already taken.");
      return;
    }
    setCreating(true);
    try {
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        command: "create_incident",
        serviceInstanceId: serviceId,
        execute: (idempotencyKey) => createIncidentCommand({
          organizationId,
          serviceInstanceId: serviceId,
          classroomId,
          childId: childId || null,
          occurredAt: new Date(occurredAt).toISOString(),
          category,
          severity,
          description: description.trim(),
          actionsTaken: actionsTaken.trim(),
          followUpRequired: followUpRequired.trim() || null,
          parentNotificationRecommended,
          idempotencyKey
        })
      });
      if (outcome.status === "unknown") { setMessage("The incident submission outcome is unknown. Do not submit a second incident; ask an administrator to verify the restricted queue."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      setDescription("");
      setActionsTaken("");
      setFollowUpRequired("");
      setMessage("Incident submitted to the restricted administrative review queue.");
    } catch {
      setError("The incident was not submitted. Refresh the roster and confirm classroom access.");
    } finally {
      setCreating(false);
    }
  }

  async function manageIncident(
    incident: IncidentView,
    action: "start_review" | "amend" | "in_app" | "in_person" | "not_required" | "resolve"
  ) {
    const note = reviewNotes[incident.id]?.trim() ?? "";
    const amendedActions = amendmentActions[incident.id]?.trim() ?? "";
    if (note.length < 10) {
      setError("Add an administrative note of at least 10 characters before continuing.");
      return;
    }
    if (action === "amend" && amendedActions.length < 3) {
      setError("Enter the corrected actions taken before adding an amendment.");
      return;
    }
    if (!enabled || incident.synthetic) return;
    setError(null);
    setMessage(null);
    setBusyId(incident.id);
    try {
      const base = {
        organizationId,
        incidentId: incident.id,
        expectedRevision: incident.revision,
        idempotencyKey: crypto.randomUUID()
      };
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        command: "update_incident",
        execute: (idempotencyKey) => {
          const operationBase = { ...base, idempotencyKey };
          if (action === "start_review") return updateIncidentCommand({ ...operationBase, action, note });
          if (action === "amend") return updateIncidentCommand({
            ...operationBase,
            action,
            reason: note,
            changes: { actionsTaken: amendedActions }
          });
          if (action === "resolve") return updateIncidentCommand({ ...operationBase, action, resolution: note });
          return updateIncidentCommand({
            ...operationBase,
            action: "record_parent_notification",
            method: action,
            note
          });
        }
      });
      if (outcome.status === "unknown") { setMessage("The incident update outcome is unknown. Do not repeat the action; verify the restricted record before retrying."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      setReviewNotes((current) => ({ ...current, [incident.id]: "" }));
      setAmendmentActions((current) => ({ ...current, [incident.id]: "" }));
      setMessage("Incident record updated with an immutable operation and audit entry.");
    } catch {
      setError("The incident changed, a required safeguard is incomplete, or access was revoked.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return <Card className="p-6 text-sm text-slate-600">Loading restricted incident operations…</Card>;
  }

  return (
    <div className="space-y-5">
      <Card className="border-coral-100 bg-coral-50 p-5 shadow-none">
        <div className="flex items-start gap-3">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-coral-700" />
          <div>
            <h2 className="font-extrabold text-coral-900">Restricted safeguarding record</h2>
            <p className="mt-1 text-sm leading-6 text-coral-800">
              Incident details are limited to authorized administrators. Guardian inbox notices remain neutral and never contain child, medical, custody, or incident details.
            </p>
          </div>
        </div>
      </Card>

      {source === "preview" ? (
        <Card className="border-amber-200 bg-amber-50 p-4 shadow-none">
          <p className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <AlertTriangle aria-hidden="true" className="size-4" /> Synthetic preview · actions disabled
          </p>
          <p className="mt-1 text-sm text-amber-800">
            No real child information is displayed and no incident or notification will be created.
          </p>
        </Card>
      ) : null}

      {message ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800" role="status">{message}</div> : null}
      {error ? <div className="rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm font-semibold text-coral-800" role="alert">{error}</div> : null}

      {canCreate || source === "preview" ? (
        <Card className="p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <FileWarning aria-hidden="true" className="mt-0.5 size-5 text-coral-700" />
            <div>
              <h2 className="text-lg font-extrabold">Report an incident</h2>
              <p className="mt-1 text-sm text-slate-600">Record facts, immediate actions, and follow-up needs. Do not diagnose or speculate.</p>
            </div>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <label className="grid gap-2 text-sm font-bold text-slate-700">Service<select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-medium text-ink" onChange={(event) => setServiceId(event.target.value)} value={serviceId}>{services.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.status}</option>)}</select></label>
            <label className="grid gap-2 text-sm font-bold text-slate-700">Classroom<select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-medium text-ink" onChange={(event) => setClassroomId(event.target.value)} value={classroomId}>{availableClassrooms.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="grid gap-2 text-sm font-bold text-slate-700">Child or classroom<select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-medium text-ink" onChange={(event) => setChildId(event.target.value)} value={childId}><option value="">Classroom only</option>{attendance.map((item) => <option key={item.childId} value={item.childId}>{childNames[item.childId] ?? `Child ${item.childId.slice(0, 8)}`} · {item.state}</option>)}</select></label>
            <label className="grid gap-2 text-sm font-bold text-slate-700">Incident time<input className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-medium text-ink" max={initialLocalDateTime()} onChange={(event) => setOccurredAt(event.target.value)} type="datetime-local" value={occurredAt} /></label>
            <label className="grid gap-2 text-sm font-bold text-slate-700">Category<select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-medium text-ink" onChange={(event) => setCategory(event.target.value as IncidentCategory)} value={category}>{incidentCategories.map((item) => <option key={item} value={item}>{categoryLabels[item]}</option>)}</select></label>
            <label className="grid gap-2 text-sm font-bold text-slate-700">Severity<select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-medium text-ink" onChange={(event) => setSeverity(event.target.value as IncidentSeverity)} value={severity}>{incidentSeverities.map((item) => <option key={item} value={item}>{severityLabels[item]}</option>)}</select></label>
          </div>
          <label className="mt-4 grid gap-2 text-sm font-bold text-slate-700">Objective description<textarea className="min-h-28 rounded-xl border border-slate-200 px-3 py-2 font-medium text-ink" maxLength={4000} onChange={(event) => setDescription(event.target.value)} placeholder="What was directly observed?" value={description} /></label>
          <label className="mt-4 grid gap-2 text-sm font-bold text-slate-700">Actions taken<textarea className="min-h-24 rounded-xl border border-slate-200 px-3 py-2 font-medium text-ink" maxLength={4000} onChange={(event) => setActionsTaken(event.target.value)} placeholder="Document the immediate response." value={actionsTaken} /></label>
          <label className="mt-4 grid gap-2 text-sm font-bold text-slate-700">Follow-up requirements <span className="font-medium text-slate-500">Optional</span><textarea className="min-h-20 rounded-xl border border-slate-200 px-3 py-2 font-medium text-ink" maxLength={2000} onChange={(event) => setFollowUpRequired(event.target.value)} value={followUpRequired} /></label>
          <label className="mt-4 flex items-start gap-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-700"><input checked={parentNotificationRecommended} className="mt-1 size-4" onChange={(event) => setParentNotificationRecommended(event.target.checked)} type="checkbox" /><span><span className="block font-bold">Recommend parent or guardian notification</span><span className="mt-1 block leading-5 text-slate-600">Injury, illness, medical, safety, and custody or pickup incidents always require an administrative notification decision.</span></span></label>
          <Button className="mt-4" disabled={!enabled || !serviceId || !classroomId || creating} onClick={submitIncident} variant="primary"><ClipboardPenLine aria-hidden="true" className="size-4" /> {creating ? "Submitting…" : "Submit restricted report"}</Button>
        </Card>
      ) : null}

      <section aria-labelledby="incident-review-title">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div><h2 className="text-xl font-extrabold" id="incident-review-title">Administrative review</h2><p className="mt-1 text-sm text-slate-600">Resolution is blocked until review and the guardian-notification decision are recorded.</p></div>
          <Badge tone="danger">{incidents.filter((item) => item.status !== "resolved").length} open</Badge>
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          {incidents.map((incident) => (
            <Card className="p-5" key={incident.id}>
              <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-500">{incident.classroomName} · {incident.occurredAtLabel}</p><h3 className="mt-1 text-lg font-extrabold">{incident.childName ?? "Classroom incident"}</h3></div><Badge tone={statusTone(incident.status)}>{statusLabels[incident.status]}</Badge></div>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-slate-500">Category</dt><dd className="mt-1 font-bold">{categoryLabels[incident.category]}</dd></div><div><dt className="text-slate-500">Severity</dt><dd className="mt-1 font-bold">{severityLabels[incident.severity]}</dd></div><div className="sm:col-span-2"><dt className="text-slate-500">Guardian notice</dt><dd className="mt-1 font-bold">{notificationLabels[incident.parentNotificationStatus]}</dd></div></dl>
              <div className="mt-4 space-y-3 text-sm leading-6"><p className="rounded-xl bg-slate-50 p-3"><span className="block font-bold">Observed facts</span>{incident.description}</p><p className="rounded-xl bg-slate-50 p-3"><span className="block font-bold">Actions taken</span>{incident.actionsTaken}</p>{incident.followUpRequired ? <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900"><span className="block font-bold">Follow-up</span>{incident.followUpRequired}</p> : null}</div>
              {(canManage || source === "preview") && incident.status !== "resolved" ? <><label className="mt-4 grid gap-2 text-sm font-bold text-slate-700">Administrative note<input className="min-h-11 rounded-xl border border-slate-200 px-3 font-medium text-ink" onChange={(event) => setReviewNotes((current) => ({ ...current, [incident.id]: event.target.value }))} placeholder="Required for every review action" value={reviewNotes[incident.id] ?? ""} /></label><label className="mt-3 grid gap-2 text-sm font-bold text-slate-700">Corrected actions taken <span className="font-medium text-slate-500">Only for an amendment</span><textarea className="min-h-20 rounded-xl border border-slate-200 px-3 py-2 font-medium text-ink" onChange={(event) => setAmendmentActions((current) => ({ ...current, [incident.id]: event.target.value }))} value={amendmentActions[incident.id] ?? ""} /></label><div className="mt-4 flex flex-wrap gap-2">{incident.reviewedAt === null ? <Button disabled={!enabled || busyId === incident.id} onClick={() => manageIncident(incident, "start_review")} size="sm" variant="ocean"><History aria-hidden="true" className="size-4" /> Start review</Button> : <Button disabled={!enabled || busyId === incident.id} onClick={() => manageIncident(incident, "amend")} size="sm" variant="secondary"><ClipboardPenLine aria-hidden="true" className="size-4" /> Add amendment</Button>}<Button disabled={!enabled || busyId === incident.id} onClick={() => manageIncident(incident, "in_app")} size="sm" variant="secondary"><BellRing aria-hidden="true" className="size-4" /> Neutral in-app notice</Button><Button disabled={!enabled || busyId === incident.id} onClick={() => manageIncident(incident, "in_person")} size="sm" variant="secondary">Record in-person notice</Button><Button disabled={!enabled || busyId === incident.id} onClick={() => manageIncident(incident, "not_required")} size="sm" variant="ghost">Record not required</Button><Button disabled={!enabled || busyId === incident.id} onClick={() => manageIncident(incident, "resolve")} size="sm" variant="primary"><CheckCircle2 aria-hidden="true" className="size-4" /> Resolve</Button></div></> : null}
              <p className="mt-4 text-xs leading-5 text-slate-500">Restricted attachment uploads are disabled until the inspection, audit, and retention pipeline is implemented.</p>
            </Card>
          ))}
          {incidents.length === 0 ? <Card className="p-6 text-sm text-slate-600">No incident records are available in this restricted view.</Card> : null}
        </div>
      </section>
    </div>
  );
}
