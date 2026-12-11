"use client";

import { onAuthStateChanged } from "firebase/auth";
import { collection, onSnapshot } from "firebase/firestore";
import { AlertTriangle, ClipboardCheck, RefreshCw, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, getFirebaseServices, isFirebaseConfigured } from "@/lib/firebase/client";
import { getOperationalSnapshotCommand, recordClassroomHeadcountCommand, reconcileClassroomHeadcountCommand, type OperationalSnapshot } from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

type ServiceOption = { id: string; name: string; status: string };

export function LiveOperationsCenter() {
  const organizationId = getConfiguredOrganizationId();
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [snapshot, setSnapshot] = useState<OperationalSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [observed, setObserved] = useState<Record<string, string>>({});
  const pendingCommands = useRef(new Map<string, string>());

  useEffect(() => {
    if (!isFirebaseConfigured() || !organizationId) { setLoading(false); return; }
    const { auth, db } = getFirebaseServices();
    let stop: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stop?.();
      if (!user) { setError("Sign in as authorized classroom or ministry staff."); setLoading(false); return; }
      stop = onSnapshot(collection(db, "organizations", organizationId, "serviceInstances"), (result) => {
        const next = result.docs.map((item) => ({ id: item.id, name: String(item.get("name") ?? item.id), status: String(item.get("status") ?? "unknown") }));
        setServices(next);
        setServiceId((current) => current || next.find((item) => item.status === "open")?.id || next[0]?.id || "");
        setLoading(false);
      }, () => { setError("Service records are unavailable or this account is not authorized."); setLoading(false); });
    });
    return () => { stop?.(); stopAuth(); };
  }, [organizationId]);

  const refresh = useCallback(async () => {
    if (!organizationId || !serviceId) return;
    setBusy("refresh"); setError(null);
    try {
      const next = await getOperationalSnapshotCommand({ organizationId, serviceInstanceId: serviceId });
      setSnapshot(next);
      setObserved((current) => Object.fromEntries(next.rooms.map((room) => [room.id, current[room.id] ?? ""])))
    } catch { setError("The live operational projection is unavailable. Refresh your session and try again."); }
    finally { setBusy(null); }
  }, [organizationId, serviceId]);

  useEffect(() => { void refresh(); const timer = window.setInterval(() => void refresh(), 15000); return () => window.clearInterval(timer); }, [refresh]);

  async function record(room: OperationalSnapshot["rooms"][number]) {
    if (!organizationId || !serviceId || !snapshot) return;
    setBusy(room.id); setMessage(null); setError(null);
    try {
      const childIds = (observed[room.id] ?? "").split(",").map((value) => value.trim()).filter(Boolean);
      const signature = `headcount:${serviceId}:${room.id}:${room.revision}`;
      const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
      pendingCommands.current.set(signature, idempotencyKey);
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        serviceInstanceId: serviceId,
        command: "record_classroom_headcount",
        idempotencyKey,
        execute: (key) => recordClassroomHeadcountCommand({ organizationId, serviceInstanceId: serviceId, classroomId: room.id, expectedRevision: room.revision, observedChildIds: childIds, unexpectedChildIds: [], note: "Physical classroom headcount recorded from the live roster.", idempotencyKey: key })
      });
      if (outcome.status === "unknown") { setError(`${room.name}: headcount outcome is unknown. Review the latest room record before retrying with the same operation identifier.`); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      const result = outcome.value;
      setMessage(result.discrepancy ? `${room.name}: discrepancy submitted for administrative review.` : `${room.name}: headcount reconciled.`);
      await refresh();
    } catch { setError(`${room.name}: headcount was not saved. The roster or revision may have changed.`); }
    finally { setBusy(null); }
  }

  async function resolve(room: OperationalSnapshot["rooms"][number]) {
    if (!organizationId || !serviceId) return;
    setBusy(room.id); setError(null);
    try {
      const signature = `headcount-resolution:${serviceId}:${room.id}:${room.revision}`;
      const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
      pendingCommands.current.set(signature, idempotencyKey);
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        serviceInstanceId: serviceId,
        command: "reconcile_classroom_headcount",
        idempotencyKey,
        execute: (key) => reconcileClassroomHeadcountCommand({ organizationId, serviceInstanceId: serviceId, classroomId: room.id, expectedRevision: room.revision, resolution: "resolved", note: "Administrative review confirmed the classroom discrepancy and operational record.", idempotencyKey: key })
      });
      if (outcome.status === "unknown") { setError(`${room.name}: reconciliation outcome is unknown. Review the discrepancy before retrying with the same operation identifier.`); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setMessage(`${room.name}: discrepancy resolved with audit history.`); await refresh();
    } catch { setError("Only an authorized independent administrator can resolve this discrepancy, and the record must be current."); }
    finally { setBusy(null); }
  }

  if (loading) return <Card className="p-6 text-sm text-slate-600">Loading live service operations…</Card>;
  if (!isFirebaseConfigured() || !organizationId) return <Card className="p-6 text-sm text-slate-600">Connect the isolated local emulator or staging Firebase environment to review live operations. No synthetic operational counts are shown here.</Card>;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><label className="text-sm font-bold" htmlFor="operations-service">Service<select className="input mt-1 min-w-64" id="operations-service" onChange={(event) => setServiceId(event.target.value)} value={serviceId}>{services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.status}</option>)}</select></label><Badge tone="success"><ShieldCheck className="mr-1 size-3.5" />Authoritative projection</Badge></div><Button disabled={busy === "refresh"} onClick={() => void refresh()} variant="secondary"><RefreshCw className="size-4" /> Refresh</Button></div>
    {error ? <p className="rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-800" role="alert">{error}</p> : null}{message ? <p className="rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800" role="status">{message}</p> : null}
    {snapshot ? <><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[["Expected", snapshot.counts.expected], ["Pre-check-in / awaiting arrival", snapshot.counts.preCheckedIn], ["Physically present", snapshot.counts.present], ["Pickup requests", snapshot.counts.pickupRequested]].map(([label, value]) => <Card className="p-4" key={String(label)}><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{label}</p><strong className="mt-2 block text-3xl">{value}</strong></Card>)}</div><Card className="overflow-hidden"><div className="border-b border-slate-100 p-5"><h2 className="flex items-center gap-2 text-xl font-extrabold"><ClipboardCheck className="size-5 text-ocean-700" /> Classroom headcounts</h2><p className="mt-1 text-sm text-slate-600">Headcounts document physical observation only. They never check children in or out automatically.</p></div><div className="divide-y divide-slate-100">{snapshot.rooms.map((room) => <div className="grid gap-4 p-5 lg:grid-cols-[1fr_1fr_auto] lg:items-end" key={room.id}><div><h3 className="font-extrabold">{room.name}</h3><p className="mt-1 text-sm text-slate-600">{room.present} physically present · capacity {room.capacity} · {room.headcountStatus}</p>{room.discrepancy ? <p className="mt-2 flex items-center gap-2 text-sm font-bold text-coral-700"><AlertTriangle className="size-4" /> Discrepancy requires review</p> : null}</div><label className="text-sm font-bold">Observed child IDs<textarea className="input mt-1 min-h-20" onChange={(event) => setObserved((current) => ({ ...current, [room.id]: event.target.value }))} value={observed[room.id] ?? room.expectedChildIds.join(", ")} /><span className="field-help">Expected: {room.expectedChildIds.join(", ") || "none"}</span></label><div className="flex gap-2"><Button disabled={busy === room.id} onClick={() => void record(room)} size="sm" variant="ocean">Record</Button>{room.discrepancy ? <Button disabled={busy === room.id} onClick={() => void resolve(room)} size="sm" variant="secondary">Resolve</Button> : null}</div></div>)}{snapshot.rooms.length === 0 ? <p className="p-8 text-sm text-slate-600">No authorized classrooms are available for this service.</p> : null}</div></Card><Card className="p-5"><h2 className="font-extrabold">Reconciliation status</h2><p className="mt-2 text-sm leading-6 text-slate-600">{snapshot.counts.unresolvedHeadcounts} headcount discrepancies · {snapshot.counts.unresolvedCorrections} attendance corrections · {snapshot.counts.assistanceRequests} active parent assistance requests. Service closure remains blocked until safeguarding-relevant discrepancies are resolved.</p><p className="mt-3 text-xs text-slate-500">Projection refreshed {new Date(snapshot.updatedAt).toLocaleTimeString()}.</p></Card></> : <Card className="p-6 text-sm text-slate-600">Select an available service to load its bounded operational projection.</Card>}
  </div>;
}
