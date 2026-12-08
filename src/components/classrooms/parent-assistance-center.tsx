"use client";

import {
  parentAssistanceCategories,
  type ParentAssistanceCategory,
  type ParentAssistanceStatus
} from "@griggs-kids/domain";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
  type DocumentData,
  type QueryConstraint
} from "firebase/firestore";
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock3,
  MessageSquareWarning,
  ShieldCheck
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
import {
  createParentAssistanceRequestCommand,
  getClassroomRosterCommand,
  updateParentAssistanceRequestCommand
} from "@/lib/firebase/commands";

type MembershipView = {
  userId: string;
  roles: string[];
  additionalPermissions: string[];
  assignedClassroomIds: string[];
};
type ServiceOption = { id: string; name: string; status: string };
type ClassroomOption = { id: string; name: string };
type AttendanceOption = { childId: string; state: string };
type AssistanceRequestView = {
  id: string;
  childId: string;
  childName: string;
  classroomId: string;
  classroomName: string;
  category: ParentAssistanceCategory;
  details: string | null;
  status: ParentAssistanceStatus;
  revision: number;
  recipientUserIds: string[];
  acknowledgedBy: string | null;
  escalationLevel: number;
  requestedAtLabel: string;
  synthetic?: boolean;
};

const categoryLabels: Record<ParentAssistanceCategory, string> = {
  general_assistance: "General assistance",
  diaper_change: "Diaper change",
  comfort: "Comfort",
  medical_concern: "Medical concern",
  early_pickup: "Early pickup",
  other: "Other"
};

const statusLabels: Record<ParentAssistanceStatus, string> = {
  open: "Awaiting acknowledgment",
  acknowledged: "Acknowledged",
  escalated: "Escalated",
  resolved: "Resolved"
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
const syntheticAttendance: AttendanceOption = {
  childId: "synthetic-child",
  state: "present"
};
const syntheticRequests: AssistanceRequestView[] = [
  {
    id: "synthetic-request-open",
    childId: "synthetic-child",
    childName: "Synthetic Child",
    classroomId: "synthetic-room",
    classroomName: "Preschool · Room 108",
    category: "comfort",
    details: "Synthetic example only. No child information is present.",
    status: "open",
    revision: 1,
    recipientUserIds: ["synthetic-guardian"],
    acknowledgedBy: null,
    escalationLevel: 0,
    requestedAtLabel: "Just now",
    synthetic: true
  },
  {
    id: "synthetic-request-acknowledged",
    childId: "synthetic-child-2",
    childName: "Demo Child",
    classroomId: "synthetic-room",
    classroomName: "Preschool · Room 108",
    category: "early_pickup",
    details: null,
    status: "acknowledged",
    revision: 2,
    recipientUserIds: ["synthetic-guardian"],
    acknowledgedBy: "synthetic-guardian",
    escalationLevel: 0,
    requestedAtLabel: "4 minutes ago",
    synthetic: true
  }
];

function timestampLabel(value: unknown): string {
  const date = (value as { toDate?: () => Date } | null)?.toDate?.();
  return date ? date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Pending";
}

function parseRequest(id: string, data: DocumentData): AssistanceRequestView | null {
  if (
    !["open", "acknowledged", "escalated", "resolved"].includes(String(data.status)) ||
    !parentAssistanceCategories.includes(data.category as ParentAssistanceCategory) ||
    typeof data.revision !== "number"
  ) {
    return null;
  }
  return {
    id,
    childId: String(data.childId ?? "unknown"),
    childName: String(data.childDisplayNameSnapshot ?? "Child"),
    classroomId: String(data.classroomId ?? "unknown"),
    classroomName: String(data.classroomNameSnapshot ?? "Classroom"),
    category: data.category as ParentAssistanceCategory,
    details: typeof data.details === "string" ? data.details : null,
    status: data.status as ParentAssistanceStatus,
    revision: data.revision,
    recipientUserIds: Array.isArray(data.recipientUserIds)
      ? data.recipientUserIds.map(String)
      : [],
    acknowledgedBy: typeof data.acknowledgedBy === "string" ? data.acknowledgedBy : null,
    escalationLevel: typeof data.escalationLevel === "number" ? data.escalationLevel : 0,
    requestedAtLabel: timestampLabel(data.requestedAt)
  };
}

function statusTone(status: ParentAssistanceStatus): "warning" | "info" | "danger" | "success" {
  if (status === "resolved") return "success";
  if (status === "escalated") return "danger";
  if (status === "acknowledged") return "info";
  return "warning";
}

export function ParentAssistanceCenter() {
  const configuredOrganizationId = getConfiguredOrganizationId();
  const liveConfigured = isFirebaseConfigured() && Boolean(configuredOrganizationId);
  const organizationId = configuredOrganizationId ?? "demo-griggs";
  const [source, setSource] = useState<"preview" | "live">("preview");
  const [membership, setMembership] = useState<MembershipView | null>(null);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([]);
  const [attendance, setAttendance] = useState<AttendanceOption[]>([]);
  const [childNames, setChildNames] = useState<Record<string, string>>({});
  const [requests, setRequests] = useState<AssistanceRequestView[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [classroomId, setClassroomId] = useState("");
  const [childId, setChildId] = useState("");
  const [category, setCategory] = useState<ParentAssistanceCategory>("general_assistance");
  const [details, setDetails] = useState("");
  const [actionNotes, setActionNotes] = useState<Record<string, string>>({});
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!liveConfigured || !configuredOrganizationId) {
      setServices([syntheticService]);
      setClassrooms([syntheticClassroom]);
      setAttendance([syntheticAttendance]);
      setChildNames({ "synthetic-child": "Synthetic Child" });
      setRequests(syntheticRequests);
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
        setMembership(null);
        setError("Sign in to access parent-assistance operations.");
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
            const nextMembership: MembershipView = {
              userId: user.uid,
              roles: Array.isArray(data.roles) ? data.roles.map(String) : [],
              additionalPermissions: Array.isArray(data.additionalPermissions)
                ? data.additionalPermissions.map(String)
                : [],
              assignedClassroomIds: Array.isArray(data.assignedClassroomIds)
                ? data.assignedClassroomIds.map(String)
                : []
            };
            setMembership(nextMembership);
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
            const nextServices = snapshot.docs.map((item) => ({
              id: item.id,
              name: typeof item.get("name") === "string" ? item.get("name") : item.id,
              status: typeof item.get("status") === "string" ? item.get("status") : "unknown"
            }));
            setServices(nextServices);
            setServiceId((current) => current || nextServices.find((item) => item.status === "open")?.id || nextServices[0]?.id || "");
          }
        ),
        onSnapshot(
          collection(db, "organizations", configuredOrganizationId, "classrooms"),
          (snapshot) =>
            setClassrooms(
              snapshot.docs.map((item) => ({
                id: item.id,
                name: typeof item.get("name") === "string" ? item.get("name") : item.id
              }))
            )
        )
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
      membership?.additionalPermissions.includes("assistance.create")
  );
  const canManage = Boolean(
    elevated ||
      membership?.roles.includes("teacher") ||
      membership?.additionalPermissions.includes("assistance.manage")
  );

  const availableClassrooms = useMemo(() => {
    if (!membership || elevated) return classrooms;
    return classrooms.filter((item) => membership.assignedClassroomIds.includes(item.id));
  }, [classrooms, elevated, membership]);

  useEffect(() => {
    if (!canCreate) return;
    setClassroomId((current) =>
      availableClassrooms.some((item) => item.id === current)
        ? current
        : availableClassrooms[0]?.id ?? ""
    );
  }, [availableClassrooms, canCreate]);

  useEffect(() => {
    if (source !== "live") return;
    if (
      !configuredOrganizationId ||
      !membership ||
      !canCreate ||
      !serviceId ||
      !classroomId
    ) {
      setAttendance([]);
      setChildNames({});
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
      (snapshot) => {
        const nextAttendance = snapshot.docs.flatMap((item) =>
          ["present", "pickup_requested"].includes(String(item.get("state")))
            ? [{ childId: item.id, state: String(item.get("state")) }]
            : []
        );
        setAttendance(nextAttendance);
        setChildId((current) =>
          nextAttendance.some((item) => item.childId === current)
            ? current
            : nextAttendance[0]?.childId ?? ""
        );
      },
      () => setError("The live classroom roster is unavailable for this account.")
    );
    return () => {
      stopAttendance();
    };
  }, [canCreate, classroomId, configuredOrganizationId, membership, serviceId, source]);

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
    if (source !== "live" || !configuredOrganizationId || !membership) return;
    if (canCreate && !classroomId) {
      setRequests([]);
      return;
    }
    const { db } = getFirebaseServices();
    if (!canCreate) {
      // Neutral inbox pointers are listable; each detailed request must pass a
      // current child-grant read, including after relationship revocation.
      let detailStops: Array<() => void> = [];
      const stopInbox = onSnapshot(query(collection(db, "organizations", configuredOrganizationId, "inbox", membership.userId, "items"), where("type", "==", "parent_assistance"), limit(50)), (inbox) => {
        detailStops.forEach((stop) => stop());
        const records = new Map<string, AssistanceRequestView>();
        setRequests([]);
        detailStops = inbox.docs.flatMap((item) => {
          const id: unknown = item.get("requestId");
          if (typeof id !== "string" || !id || id.includes("/")) return [];
          return [onSnapshot(doc(db, "organizations", configuredOrganizationId, "parentAssistanceRequests", id), (request) => {
            const parsed = request.exists() ? parseRequest(request.id, request.data()) : null;
            if (parsed) records.set(id, parsed); else records.delete(id);
            setRequests([...records.values()]);
          }, () => { records.delete(id); setRequests([...records.values()]); })];
        });
      }, () => { detailStops.forEach((stop) => stop()); setRequests([]); setError("Parent-assistance requests are unavailable for this account."); });
      return () => { stopInbox(); detailStops.forEach((stop) => stop()); };
    }
    const constraints: QueryConstraint[] = canCreate && classroomId
      ? [where("classroomId", "==", classroomId)]
      : [where("recipientUserIds", "array-contains", membership.userId)];
    const stop = onSnapshot(
      query(
        collection(db, "organizations", configuredOrganizationId, "parentAssistanceRequests"),
        ...constraints
      ),
      (snapshot) =>
        setRequests(
          snapshot.docs
            .map((item) => parseRequest(item.id, item.data()))
            .filter((item): item is AssistanceRequestView => item !== null)
            .sort((left, right) => Number(left.status === "resolved") - Number(right.status === "resolved"))
        ),
      () => setError("Parent-assistance requests are unavailable for this account.")
    );
    return stop;
  }, [canCreate, classroomId, configuredOrganizationId, membership, source]);

  const enabled = source === "live";

  async function createRequest() {
    setError(null);
    setMessage(null);
    if (!enabled || !serviceId || !classroomId || !childId) return;
    if (category === "other" && details.trim().length < 3) {
      setError("Add a brief explanation for an Other request.");
      return;
    }
    setCreating(true);
    try {
      const result = await createParentAssistanceRequestCommand({
        organizationId,
        serviceInstanceId: serviceId,
        classroomId,
        childId,
        category,
        ...(details.trim() ? { details: details.trim() } : {}),
        idempotencyKey: crypto.randomUUID()
      });
      setDetails("");
      setMessage(
        result.notificationStatus === "no_authorized_recipient"
          ? "Request saved, but no active authorized guardian could receive an in-app notice. Escalate to ministry administration."
          : `Request saved and ${result.recipientCount ?? 0} authorized guardian notice${result.recipientCount === 1 ? " was" : "s were"} created.`
      );
    } catch {
      setError("The request was not saved. Refresh the roster and verify the child is still present.");
    } finally {
      setCreating(false);
    }
  }

  async function updateRequest(
    item: AssistanceRequestView,
    action: "acknowledge" | "escalate" | "resolve"
  ) {
    setError(null);
    setMessage(null);
    const reason = actionNotes[item.id]?.trim();
    if (action !== "acknowledge" && (!reason || reason.length < 5)) {
      setError(`Add a brief ${action === "resolve" ? "resolution note" : "escalation reason"}.`);
      return;
    }
    if (!enabled || item.synthetic) return;
    setBusyRequestId(item.id);
    try {
      const base = {
        organizationId,
        requestId: item.id,
        expectedRevision: item.revision,
        idempotencyKey: crypto.randomUUID()
      };
      if (action === "acknowledge") {
        await updateParentAssistanceRequestCommand({ ...base, action });
      } else {
        await updateParentAssistanceRequestCommand({ ...base, action, reason: reason! });
      }
      setActionNotes((current) => ({ ...current, [item.id]: "" }));
      setMessage(
        action === "acknowledge"
          ? "The classroom team can now see your acknowledgment."
          : action === "resolve"
            ? "The assistance request is resolved."
            : "The request was escalated and remains open."
      );
    } catch {
      setError("The request changed or access was revoked. Refresh and review the current status.");
    } finally {
      setBusyRequestId(null);
    }
  }

  if (loading) {
    return <Card className="p-6 text-sm text-slate-600">Loading parent-assistance operations…</Card>;
  }

  return (
    <div className="space-y-5">
      <Card className="border-ocean-100 bg-ocean-50 p-5 shadow-none">
        <div className="flex items-start gap-3">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ocean-700" />
          <div>
            <h2 className="font-extrabold text-ocean-900">Discreet by design</h2>
            <p className="mt-1 text-sm leading-6 text-ocean-800">
              Lock-screen and inbox previews say only that classroom assistance is requested. Reasons and child context stay inside the authenticated application.
            </p>
          </div>
        </div>
      </Card>

      {source === "preview" ? (
        <Card className="border-amber-200 bg-amber-50 p-4 shadow-none">
          <p className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <AlertTriangle aria-hidden="true" className="size-4" /> Synthetic preview
          </p>
          <p className="mt-1 text-sm text-amber-800">
            Firebase is not configured in this browser. Actions are disabled and no notice will be sent.
          </p>
        </Card>
      ) : null}

      {message ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800" role="status">
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-xl border border-coral-200 bg-coral-50 px-4 py-3 text-sm font-semibold text-coral-800" role="alert">
          {error}
        </div>
      ) : null}

      {canCreate || source === "preview" ? (
        <Card className="p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <MessageSquareWarning aria-hidden="true" className="mt-0.5 size-5 text-ocean-700" />
            <div>
              <h2 className="text-lg font-extrabold">Request a parent or guardian</h2>
              <p className="mt-1 text-sm text-slate-600">
                Only children currently recorded as physically present are available.
              </p>
            </div>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <label className="grid gap-2 text-sm font-bold text-slate-700">
              Service
              <select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-medium text-ink" onChange={(event) => setServiceId(event.target.value)} value={serviceId}>
                {services.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.status}</option>)}
              </select>
            </label>
            <label className="grid gap-2 text-sm font-bold text-slate-700">
              Classroom
              <select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-medium text-ink" onChange={(event) => setClassroomId(event.target.value)} value={classroomId}>
                {availableClassrooms.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className="grid gap-2 text-sm font-bold text-slate-700">
              Child
              <select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-medium text-ink" onChange={(event) => setChildId(event.target.value)} value={childId}>
                {attendance.map((item) => <option key={item.childId} value={item.childId}>{childNames[item.childId] ?? `Child ${item.childId.slice(0, 8)}`}</option>)}
              </select>
            </label>
            <label className="grid gap-2 text-sm font-bold text-slate-700">
              Reason
              <select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-medium text-ink" onChange={(event) => setCategory(event.target.value as ParentAssistanceCategory)} value={category}>
                {parentAssistanceCategories.map((item) => <option key={item} value={item}>{categoryLabels[item]}</option>)}
              </select>
            </label>
          </div>
          <label className="mt-4 grid gap-2 text-sm font-bold text-slate-700">
            Private in-app details <span className="font-medium text-slate-500">Optional except for Other</span>
            <textarea className="min-h-24 rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium text-ink" maxLength={500} onChange={(event) => setDetails(event.target.value)} placeholder="Keep the note concise. It will never be copied into the lock-screen notice." value={details} />
          </label>
          <Button className="mt-4" disabled={!enabled || !childId || creating} onClick={createRequest} variant="ocean">
            <BellRing aria-hidden="true" className="size-4" /> {creating ? "Saving…" : "Request guardian"}
          </Button>
        </Card>
      ) : null}

      <section aria-labelledby="assistance-queue-title">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-extrabold" id="assistance-queue-title">Active assistance</h2>
            <p className="mt-1 text-sm text-slate-600">Acknowledgment does not resolve the classroom need.</p>
          </div>
          <Badge tone="info">{requests.filter((item) => item.status !== "resolved").length} active</Badge>
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          {requests.map((item) => {
            const isRecipient = membership ? item.recipientUserIds.includes(membership.userId) : false;
            const canAcknowledge = isRecipient && !item.acknowledgedBy && item.status !== "resolved";
            const active = item.status !== "resolved";
            return (
              <Card className="p-5" key={item.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-500">{item.classroomName}</p>
                    <h3 className="mt-1 text-lg font-extrabold">{item.childName}</h3>
                  </div>
                  <Badge tone={statusTone(item.status)}>{statusLabels[item.status]}</Badge>
                </div>
                <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                  <div><dt className="text-slate-500">Reason</dt><dd className="mt-1 font-bold">{categoryLabels[item.category]}</dd></div>
                  <div><dt className="text-slate-500">Requested</dt><dd className="mt-1 font-bold">{item.requestedAtLabel}</dd></div>
                  <div><dt className="text-slate-500">Acknowledgment</dt><dd className="mt-1 font-bold">{item.acknowledgedBy ? "Received" : "Waiting"}</dd></div>
                  <div><dt className="text-slate-500">Escalations</dt><dd className="mt-1 font-bold">{item.escalationLevel}</dd></div>
                </dl>
                {item.details ? <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-700">{item.details}</p> : null}
                {active && canManage ? (
                  <label className="mt-4 grid gap-2 text-sm font-bold text-slate-700">
                    Escalation or resolution note
                    <input className="min-h-11 rounded-xl border border-slate-200 px-3 font-medium text-ink" onChange={(event) => setActionNotes((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Required for staff action" value={actionNotes[item.id] ?? ""} />
                  </label>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-2">
                  {canAcknowledge ? (
                    <Button disabled={!enabled || busyRequestId === item.id} onClick={() => updateRequest(item, "acknowledge")} size="sm" variant="ocean">
                      <CheckCircle2 aria-hidden="true" className="size-4" /> Acknowledge
                    </Button>
                  ) : null}
                  {active && canManage ? (
                    <>
                      <Button disabled={!enabled || busyRequestId === item.id} onClick={() => updateRequest(item, "escalate")} size="sm" variant="secondary">
                        <AlertTriangle aria-hidden="true" className="size-4" /> Escalate
                      </Button>
                      <Button disabled={!enabled || busyRequestId === item.id} onClick={() => updateRequest(item, "resolve")} size="sm" variant="primary">
                        <CheckCircle2 aria-hidden="true" className="size-4" /> Resolve
                      </Button>
                    </>
                  ) : null}
                  {active && !canAcknowledge && !canManage ? (
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500"><Clock3 aria-hidden="true" className="size-4" /> Waiting for classroom follow-up</span>
                  ) : null}
                </div>
              </Card>
            );
          })}
          {requests.length === 0 ? (
            <Card className="p-6 text-sm text-slate-600">No parent-assistance requests match this view.</Card>
          ) : null}
        </div>
      </section>
    </div>
  );
}
