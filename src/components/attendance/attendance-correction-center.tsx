"use client";

import {
  attendanceCorrectionStates,
  type AttendanceCorrectionState,
  type AttendanceState
} from "@griggs-kids/domain";
import { onAuthStateChanged } from "firebase/auth";
import { collection, onSnapshot, query, where, type DocumentData } from "firebase/firestore";
import { AlertTriangle, CheckCircle2, History, ShieldCheck, XCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  getConfiguredOrganizationId,
  getFirebaseServices,
  isFirebaseConfigured
} from "@/lib/firebase/client";
import {
  getAuthorizedClassroomsCommand,
  proposeAttendanceCorrectionCommand,
  reviewAttendanceCorrectionCommand
} from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

type ServiceOption = { id: string; name: string; status: string };
type ClassroomOption = { id: string; name: string };
type AttendanceOption = {
  childId: string;
  state: AttendanceState;
  classroomId: string | null;
  revision: number;
};
type CorrectionRequest = {
  id: string;
  childId: string;
  beforeState: AttendanceState;
  beforeClassroomId: string | null;
  correctedState: AttendanceCorrectionState;
  correctedClassroomId: string | null;
  reason: string;
  proposedBy: string;
  effectiveAtLabel: string;
  synthetic?: boolean;
};

const stateLabels: Record<AttendanceState, string> = {
  pre_checked_in: "Pre-checked in",
  checked_in: "Awaiting handoff",
  present: "Present in classroom",
  pickup_requested: "Pickup requested",
  checked_out: "Checked out",
  cancelled: "Cancelled",
  no_show: "No-show"
};

const syntheticService: ServiceOption = {
  id: "synthetic-service",
  name: "Synthetic Sunday Service",
  status: "closed"
};
const syntheticClassroom: ClassroomOption = { id: "synthetic-room", name: "Preschool · Room 108" };
const syntheticAttendance: AttendanceOption = {
  childId: "synthetic-child",
  state: "checked_in",
  classroomId: "synthetic-room",
  revision: 4
};
const syntheticCorrection: CorrectionRequest = {
  id: "synthetic-correction",
  childId: "synthetic-child",
  beforeState: "checked_in",
  beforeClassroomId: "synthetic-room",
  correctedState: "no_show",
  correctedClassroomId: null,
  reason: "Synthetic reconciliation example; no child information is present.",
  proposedBy: "synthetic-admin",
  effectiveAtLabel: "Nov 30, 2026, 10:15 AM",
  synthetic: true
};

function initialLocalDateTime(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function parseService(id: string, data: DocumentData): ServiceOption {
  return {
    id,
    name: typeof data.name === "string" ? data.name : `Service ${id}`,
    status: typeof data.status === "string" ? data.status : "unknown"
  };
}

function parseCorrection(id: string, data: DocumentData): CorrectionRequest | null {
  if (data.status !== "pending" || !data.before) {
    return null;
  }
  const effectiveDate = data.effectiveAt?.toDate?.() as Date | undefined;
  return {
    id,
    childId: String(data.childId ?? "unknown"),
    beforeState: data.before.state as AttendanceState,
    beforeClassroomId:
      typeof data.before.classroomId === "string" ? data.before.classroomId : null,
    correctedState: data.correctedState as AttendanceCorrectionState,
    correctedClassroomId:
      typeof data.correctedClassroomId === "string" ? data.correctedClassroomId : null,
    reason: String(data.reason ?? "No proposal reason recorded"),
    proposedBy: String(data.proposedBy ?? "unknown"),
    effectiveAtLabel: effectiveDate ? effectiveDate.toLocaleString() : "Pending timestamp"
  };
}

export function AttendanceCorrectionCenter() {
  const configuredOrganizationId = getConfiguredOrganizationId();
  const liveConfigured = isFirebaseConfigured() && Boolean(configuredOrganizationId);
  const organizationId = configuredOrganizationId ?? "demo-griggs";
  const [source, setSource] = useState<"live" | "preview">("preview");
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([]);
  const [attendance, setAttendance] = useState<AttendanceOption[]>([]);
  const [corrections, setCorrections] = useState<CorrectionRequest[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [childId, setChildId] = useState("");
  const [correctedState, setCorrectedState] = useState<AttendanceCorrectionState>("no_show");
  const [correctedClassroomId, setCorrectedClassroomId] = useState("");
  const [effectiveAt, setEffectiveAt] = useState(initialLocalDateTime);
  const [proposalReason, setProposalReason] = useState("");
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pendingCommands = useRef(new Map<string, string>());

  useEffect(() => {
    if (!liveConfigured || !configuredOrganizationId) {
      setServices([syntheticService]);
      setClassrooms([syntheticClassroom]);
      setAttendance([syntheticAttendance]);
      setCorrections([syntheticCorrection]);
      setServiceId(syntheticService.id);
      setChildId(syntheticAttendance.childId);
      setLoading(false);
      return;
    }

    const { auth, db } = getFirebaseServices();
    const unsubscribers: Array<() => void> = [];
    const stopAuth = onAuthStateChanged(auth, (user) => {
      unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
      if (!user) {
        setError("Sign in as an authorized administrator to review attendance corrections.");
        setLoading(false);
        return;
      }
      unsubscribers.push(
        onSnapshot(
          collection(db, "organizations", configuredOrganizationId, "serviceInstances"),
          (snapshot) => {
            const nextServices = snapshot.docs.map((item) => parseService(item.id, item.data()));
            setServices(nextServices);
            setServiceId((current) => current || nextServices[0]?.id || "");
            setSource("live");
            setLoading(false);
          },
          () => {
            setError("Service records are unavailable or this account is not authorized.");
            setLoading(false);
          }
        )
      );
      void getAuthorizedClassroomsCommand({ organizationId: configuredOrganizationId })
        .then(({ classrooms: nextClassrooms }) =>
          setClassrooms(nextClassrooms.map((item) => ({ id: item.id, name: item.name })))
        )
        .catch(() => setError("Classroom records are unavailable or this account is not authorized."));
    });
    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      stopAuth();
    };
  }, [configuredOrganizationId, liveConfigured]);

  useEffect(() => {
    if (source !== "live" || !configuredOrganizationId || !serviceId) {
      return;
    }
    const { db } = getFirebaseServices();
    const stopAttendance = onSnapshot(
      collection(
        db,
        "organizations",
        configuredOrganizationId,
        "serviceInstances",
        serviceId,
        "attendance"
      ),
      (snapshot) => {
        const nextAttendance = snapshot.docs.flatMap((item) => {
          const data = item.data();
          if (!stateLabels[data.state as AttendanceState] || typeof data.revision !== "number") {
            return [];
          }
          return [
            {
              childId: item.id,
              state: data.state as AttendanceState,
              classroomId: typeof data.classroomId === "string" ? data.classroomId : null,
              revision: data.revision
            }
          ];
        });
        setAttendance(nextAttendance);
        setChildId((current) =>
          nextAttendance.some((item) => item.childId === current)
            ? current
            : nextAttendance[0]?.childId ?? ""
        );
      },
      () => setError("Attendance records are unavailable for this service.")
    );
    const stopCorrections = onSnapshot(
      query(
        collection(
          db,
          "organizations",
          configuredOrganizationId,
          "serviceInstances",
          serviceId,
          "attendanceCorrectionRequests"
        ),
        where("status", "==", "pending")
      ),
      (snapshot) =>
        setCorrections(
          snapshot.docs
            .map((item) => parseCorrection(item.id, item.data()))
            .filter((item): item is CorrectionRequest => item !== null)
        ),
      () => setError("The correction review queue is unavailable for this service.")
    );
    return () => {
      stopAttendance();
      stopCorrections();
    };
  }, [configuredOrganizationId, serviceId, source]);

  const selectedAttendance = useMemo(
    () => attendance.find((item) => item.childId === childId) ?? null,
    [attendance, childId]
  );
  const enabled = source === "live";

  async function proposeCorrection() {
    setError(null);
    setMessage(null);
    if (!enabled || !selectedAttendance) {
      return;
    }
    if (proposalReason.trim().length < 10) {
      setError("Document at least ten characters of reconciliation evidence.");
      return;
    }
    const classroom = correctedClassroomId || null;
    if (["present", "pickup_requested"].includes(correctedState) && !classroom) {
      setError("A physically present child must have a corrected classroom.");
      return;
    }
    if (
      selectedAttendance.state === correctedState &&
      selectedAttendance.classroomId === classroom
    ) {
      setError("Choose a state or classroom that differs from the current record.");
      return;
    }

    setBusy(true);
    try {
      const signature = `correction-propose:${serviceId}:${selectedAttendance.childId}:${selectedAttendance.revision}:${correctedState}:${classroom ?? "none"}`;
      const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
      pendingCommands.current.set(signature, idempotencyKey);
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        serviceInstanceId: serviceId,
        command: "propose_attendance_correction",
        idempotencyKey,
        execute: (key) => proposeAttendanceCorrectionCommand({
        organizationId,
        serviceInstanceId: serviceId,
        childId: selectedAttendance.childId,
        expectedRevision: selectedAttendance.revision,
        correctedState,
        correctedClassroomId: classroom,
        effectiveAt: new Date(effectiveAt).toISOString(),
        idempotencyKey: key,
        reason: proposalReason.trim()
        })
      });
      if (outcome.status === "unknown") { setError("Correction proposal outcome is unknown. Review the correction queue before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setProposalReason("");
      setMessage("Correction submitted for independent administrative review.");
    } catch {
      setError("The proposal was not saved. Refresh the authoritative record and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function decide(correction: CorrectionRequest, decision: "approve" | "reject") {
    setError(null);
    setMessage(null);
    if (!enabled || correction.synthetic) {
      return;
    }
    const reason = reviewReasons[correction.id]?.trim() ?? "";
    if (reason.length < 10) {
      setError("Document at least ten characters of independent review evidence.");
      return;
    }
    setBusy(true);
    try {
      const signature = `correction-review:${serviceId}:${correction.id}:${decision}`;
      const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
      pendingCommands.current.set(signature, idempotencyKey);
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        serviceInstanceId: serviceId,
        command: "review_attendance_correction",
        idempotencyKey,
        execute: (key) => reviewAttendanceCorrectionCommand({
        organizationId,
        serviceInstanceId: serviceId,
        correctionId: correction.id,
        decision,
        reason,
        idempotencyKey: key
        })
      });
      if (outcome.status === "unknown") { setError("Correction review outcome is unknown. Refresh the queue before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setMessage(decision === "approve" ? "Correction approved and recorded." : "Correction rejected.");
    } catch {
      setError(
        "The decision was not saved. The proposer cannot self-approve, and stale records require a new proposal."
      );
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <Card className="p-6 text-sm text-slate-600">Loading authorized attendance records…</Card>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm leading-6 text-slate-600">
          Corrections preserve the original record and require an independent administrator. Checkout
          corrections must use the secure pickup workflow.
        </p>
        <Badge tone={enabled ? "success" : "warning"}>
          {enabled ? "Live authorized records" : "Synthetic preview · actions disabled"}
        </Badge>
      </div>

      {error ? <p className="rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
      {message ? <p className="rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800" role="status">{message}</p> : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <Card className="p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ocean-50 text-ocean-700">
              <History aria-hidden="true" className="size-5" />
            </span>
            <div>
              <h2 className="text-lg font-extrabold">Propose a correction</h2>
              <p className="mt-1 text-sm text-slate-500">The current revision is locked when you submit.</p>
            </div>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-bold">
              Service
              <select className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3" onChange={(event) => setServiceId(event.target.value)} value={serviceId}>
                {services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.status}</option>)}
              </select>
            </label>
            <label className="text-sm font-bold">
              Attendance record
              <select className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3" onChange={(event) => setChildId(event.target.value)} value={childId}>
                {attendance.map((item) => <option key={item.childId} value={item.childId}>{item.childId} · {stateLabels[item.state]} · rev {item.revision}</option>)}
              </select>
            </label>
            <label className="text-sm font-bold">
              Corrected state
              <select className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3" onChange={(event) => setCorrectedState(event.target.value as AttendanceCorrectionState)} value={correctedState}>
                {attendanceCorrectionStates.map((state) => <option key={state} value={state}>{stateLabels[state]}</option>)}
              </select>
            </label>
            <label className="text-sm font-bold">
              Corrected classroom
              <select className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3" onChange={(event) => setCorrectedClassroomId(event.target.value)} value={correctedClassroomId}>
                <option value="">No classroom</option>
                {classrooms.map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
              </select>
            </label>
            <label className="text-sm font-bold sm:col-span-2">
              Effective date and time
              <input className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 sm:max-w-sm" onChange={(event) => setEffectiveAt(event.target.value)} type="datetime-local" value={effectiveAt} />
            </label>
            <label className="text-sm font-bold sm:col-span-2">
              Reconciliation evidence
              <textarea className="mt-2 min-h-28 w-full rounded-xl border border-slate-200 p-3" onChange={(event) => setProposalReason(event.target.value)} placeholder="Describe what was wrong, how it was verified, and the authoritative source." value={proposalReason} />
            </label>
          </div>
          <div className="mt-5 flex justify-end">
            <Button disabled={!enabled || busy || !selectedAttendance} onClick={proposeCorrection} variant="ocean">
              <ShieldCheck aria-hidden="true" className="size-4" /> Submit for independent review
            </Button>
          </div>
        </Card>

        <Card className="h-fit p-5">
          <h2 className="font-extrabold">Safeguarding boundary</h2>
          <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-600">
            <li className="flex gap-2"><ShieldCheck aria-hidden="true" className="mt-1 size-4 shrink-0 text-ocean-600" />The proposer cannot approve their own correction.</li>
            <li className="flex gap-2"><ShieldCheck aria-hidden="true" className="mt-1 size-4 shrink-0 text-ocean-600" />A stale revision aborts without changing attendance.</li>
            <li className="flex gap-2"><ShieldCheck aria-hidden="true" className="mt-1 size-4 shrink-0 text-ocean-600" />Before and after values remain in immutable history and audit records.</li>
            <li className="flex gap-2"><AlertTriangle aria-hidden="true" className="mt-1 size-4 shrink-0 text-amber-700" />This screen cannot mark a child checked out.</li>
          </ul>
        </Card>
      </div>

      <section aria-labelledby="correction-review-heading">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold" id="correction-review-heading">Pending independent review</h2>
            <p className="mt-1 text-sm text-slate-600">Review the original and corrected values before deciding.</p>
          </div>
          <Badge tone={corrections.length ? "warning" : "success"}>{corrections.length} pending</Badge>
        </div>
        {corrections.length === 0 ? (
          <Card className="p-8 text-center"><CheckCircle2 aria-hidden="true" className="mx-auto size-7 text-emerald-600" /><p className="mt-3 font-extrabold">No corrections waiting</p></Card>
        ) : (
          <div className="space-y-4">
            {corrections.map((correction) => (
              <Card className="p-5 sm:p-6" key={correction.id}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="font-extrabold">Child record {correction.childId}</p>
                    <p className="mt-1 text-sm text-slate-500">Effective {correction.effectiveAtLabel} · proposed by {correction.proposedBy}</p>
                  </div>
                  <Badge tone="warning">Independent approval required</Badge>
                </div>
                <dl className="mt-5 grid gap-3 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2">
                  <div><dt className="text-xs font-bold uppercase tracking-wider text-slate-600">Original</dt><dd className="mt-1 text-sm font-semibold">{stateLabels[correction.beforeState]} · {correction.beforeClassroomId ?? "No classroom"}</dd></div>
                  <div><dt className="text-xs font-bold uppercase tracking-wider text-slate-600">Proposed</dt><dd className="mt-1 text-sm font-semibold">{stateLabels[correction.correctedState]} · {correction.correctedClassroomId ?? "No classroom"}</dd></div>
                </dl>
                <p className="mt-4 text-sm leading-6 text-slate-600"><span className="font-bold text-ink">Proposal evidence:</span> {correction.reason}</p>
                <label className="mt-4 block text-sm font-bold">
                  Independent review evidence
                  <textarea className="mt-2 min-h-24 w-full rounded-xl border border-slate-200 p-3" disabled={!enabled || correction.synthetic} onChange={(event) => setReviewReasons((current) => ({ ...current, [correction.id]: event.target.value }))} value={reviewReasons[correction.id] ?? ""} />
                </label>
                <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button disabled={!enabled || busy || correction.synthetic} onClick={() => decide(correction, "reject")} variant="danger"><XCircle aria-hidden="true" className="size-4" /> Reject correction</Button>
                  <Button disabled={!enabled || busy || correction.synthetic} onClick={() => decide(correction, "approve")} variant="ocean"><ShieldCheck aria-hidden="true" className="size-4" /> Approve correction</Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
