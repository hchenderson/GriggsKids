"use client";

import { getNextAttendanceState, type AttendanceState } from "@griggs-kids/domain";
import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import {
  AlertTriangle,
  Baby,
  Check,
  ClipboardCheck,
  FileWarning,
  MessageSquareWarning,
  MoreHorizontal,
  MoveRight,
  ShieldCheck,
  UserRoundCheck
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { demoRoster } from "@/lib/demo-data";
import {
  getConfiguredOrganizationId,
  getFirebaseServices,
  isFirebaseConfigured
} from "@/lib/firebase/client";
import { getAuthorizedClassroomsCommand, getClassroomRosterCommand, transferAttendanceCommand, transitionAttendanceCommand } from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

const stateLabels: Record<AttendanceState, string> = {
  pre_checked_in: "Pre-checked",
  checked_in: "Awaiting handoff",
  present: "Present",
  pickup_requested: "Pickup requested",
  checked_out: "Checked out",
  cancelled: "Cancelled",
  no_show: "No-show"
};

type LiveRoom = { id: string; name: string; maximumCapacity: number | null };
type LiveRow = { childId: string; preferredName: string; classroomId: string; state: AttendanceState; revision: number };

function LiveClassroomRoster() {
  const organizationId = getConfiguredOrganizationId();
  const [userId, setUserId] = useState<string | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [assignedRoomIds, setAssignedRoomIds] = useState<string[]>([]);
  const [service, setService] = useState<{ id: string; name: string; status: string } | null>(null);
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [rowsByRoom, setRowsByRoom] = useState<Record<string, LiveRow[]>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [transferTo, setTransferTo] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const pendingCommands = useRef(new Map<string, string>());

  const admin = roles.includes("organization_owner") || roles.includes("ministry_admin");
  const canArrive = admin || roles.includes("teacher");
  const canPickup = admin || roles.includes("teacher");
  const canTransfer = admin || roles.includes("teacher");

  useEffect(() => {
    if (!organizationId) return;
    const { auth, db } = getFirebaseServices();
    let stopMembership: (() => void) | undefined;
    let stopServices: (() => void) | undefined;
    let stopRooms: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopMembership?.();
      stopServices?.();
      stopRooms?.();
      setUserId(user?.uid ?? null);
      setRoles([]);
      setAssignedRoomIds([]);
      setRooms([]);
      setService(null);
      setRowsByRoom({});
      setNames({});
      if (!user) return;
      stopMembership = onSnapshot(doc(db, "organizations", organizationId, "members", user.uid), (member) => {
        if (!member.exists() || member.get("status") !== "active") {
          stopServices?.();
          stopRooms?.();
          stopServices = undefined;
          stopRooms = undefined;
          setRoles([]);
          setAssignedRoomIds([]);
          setRooms([]);
          setService(null);
          setRowsByRoom({});
          setNames({});
          setError("Roster access could not be verified.");
          return;
        }
        setRoles((member.get("roles") as string[] | undefined) ?? []);
        setAssignedRoomIds((member.get("assignedClassroomIds") as string[] | undefined) ?? []);
        stopServices?.();
        stopRooms?.();
        stopServices = onSnapshot(collection(db, "organizations", organizationId, "serviceInstances"), (snapshot) => {
          const next = snapshot.docs
            .map((item) => ({ id: item.id, name: String(item.get("name") ?? item.id), status: String(item.get("status") ?? "unknown") }))
            .filter((item) => item.status !== "cancelled");
          setService((current) => next.find((item) => item.id === current?.id) ?? next.find((item) => item.status === "open") ?? next[0] ?? null);
        }, () => setError("Service information is unavailable."));
        stopRooms = () => undefined;
        void getAuthorizedClassroomsCommand({ organizationId }).then(({ classrooms }) => setRooms(classrooms)).catch(() => setError("Classroom configuration is unavailable."));
      }, () => setError("Roster access could not be verified."));
    });
    return () => { stopAuth(); stopMembership?.(); stopServices?.(); stopRooms?.(); };
  }, [organizationId]);

  const visibleRooms = useMemo(() => admin ? rooms : rooms.filter((room) => assignedRoomIds.includes(room.id)), [admin, assignedRoomIds, rooms]);

  useEffect(() => {
    if (!organizationId || !userId || !service || visibleRooms.length === 0) return;
    const { db } = getFirebaseServices();
    const stops: Array<() => void> = [];
    for (const room of visibleRooms) {
      const attendance = collection(db, "organizations", organizationId, "serviceInstances", service.id, "attendance");
      stops.push(onSnapshot(query(attendance, where("classroomId", "==", room.id)), (snapshot) => {
        setRowsByRoom((current) => ({ ...current, [room.id]: snapshot.docs.map((item) => ({ childId: item.id, preferredName: "Child", classroomId: room.id, state: String(item.get("state") ?? "checked_in") as AttendanceState, revision: Number(item.get("revision") ?? 0) })) }));
      }, () => setError("The live classroom roster is unavailable.")));
    }
    return () => stops.forEach((stop) => stop());
  }, [organizationId, service, userId, visibleRooms]);

  useEffect(() => {
    if (!organizationId || !service || !userId || visibleRooms.length === 0) return;
    let cancelled = false;
    void Promise.all(visibleRooms.map((room) => getClassroomRosterCommand({ organizationId, serviceInstanceId: service.id, classroomId: room.id })))
      .then((projections) => {
        if (cancelled) return;
        setNames(Object.fromEntries(projections.flatMap((projection) => projection.rows.map((row) => [row.childId, row.preferredName]))));
      })
      .catch(() => { if (!cancelled) setError("The authorized roster projection is unavailable."); });
    return () => { cancelled = true; };
  }, [organizationId, service, userId, visibleRooms]);

  useEffect(() => {
    if (!selectedRoomId && visibleRooms[0]) setSelectedRoomId(visibleRooms[0].id);
    if (selectedRoomId && !visibleRooms.some((room) => room.id === selectedRoomId)) setSelectedRoomId(visibleRooms[0]?.id ?? "");
  }, [selectedRoomId, visibleRooms]);

  const currentRoom = visibleRooms.find((room) => room.id === selectedRoomId) ?? null;
  const rows = (rowsByRoom[selectedRoomId] ?? []).map((row) => ({ ...row, preferredName: names[row.childId] ?? row.preferredName }));
  const physicalCount = rows.filter((row) => row.state === "present" || row.state === "pickup_requested").length;

  async function transition(row: LiveRow, action: "confirm_handoff" | "request_pickup") {
    if (!organizationId || !service || busy) return;
    setBusy(row.childId);
    setError(null);
    setMessage(null);
    const signature = `attendance:${service.id}:${row.childId}:${action}`;
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
    pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        serviceInstanceId: service.id,
        command: "transition_attendance",
        idempotencyKey,
        execute: (key) => transitionAttendanceCommand({ organizationId, serviceInstanceId: service.id, childId: row.childId, action, classroomId: row.classroomId, idempotencyKey: key })
      });
      if (outcome.status === "unknown") { setError(`The ${action === "confirm_handoff" ? "arrival" : "pickup"} operation outcome is unknown. Review the live row before retrying with the same operation identifier.`); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setMessage(action === "confirm_handoff" ? "Physical arrival confirmed; the roster will update from Firestore." : "Pickup requested; staff checkout must still verify the credential and adult.");
    } catch {
      setError("The roster changed or the action was not authorized. Refresh before retrying.");
    } finally { setBusy(null); }
  }

  async function transfer(row: LiveRow) {
    if (!organizationId || !service || !transferTo || transferReason.trim().length < 3 || busy) return;
    setBusy(`transfer:${row.childId}`);
    setError(null);
    setMessage(null);
    const signature = `transfer:${service.id}:${row.childId}:${row.revision}:${transferTo}`;
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
    pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        serviceInstanceId: service.id,
        command: "transfer_attendance",
        idempotencyKey,
        execute: (key) => transferAttendanceCommand({ organizationId, serviceInstanceId: service.id, childId: row.childId, fromClassroomId: row.classroomId, toClassroomId: transferTo, expectedRevision: row.revision, reason: transferReason.trim(), idempotencyKey: key })
      });
      if (outcome.status === "unknown") { setError("The transfer outcome is unknown. Review both classroom rosters before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setMessage("Classroom transfer recorded with a new attendance revision and audit entry.");
      setTransferReason("");
    } catch {
      setError("Transfer was not completed. The destination may be full or the attendance revision may be stale.");
    } finally { setBusy(null); }
  }

  if (!userId || visibleRooms.length === 0) return <Card className="p-6 text-sm text-slate-600">No assigned live classroom roster is available for this account.</Card>;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div><div className="flex flex-wrap items-center gap-2"><h2 className="text-xl font-extrabold">Live classroom roster</h2><Badge tone="success">Firestore live</Badge></div><p className="mt-1 text-sm text-slate-500">Physical attendance only · service {service?.name ?? "loading"}</p></div>
          <label className="grid gap-2 text-sm font-bold">Room<select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3" onChange={(event) => setSelectedRoomId(event.target.value)} value={selectedRoomId}>{visibleRooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}</select></label>
        </div>
        {message ? <p className="border-b border-emerald-100 bg-emerald-50 px-5 py-3 text-sm font-semibold text-emerald-800" role="status">{message}</p> : null}
        {error ? <p className="border-b border-red-100 bg-red-50 px-5 py-3 text-sm font-semibold text-red-800" role="alert">{error}</p> : null}
        <div className="divide-y divide-slate-100">
          {rows.map((row) => <article className="p-5 sm:p-6" key={row.childId}><div className="flex items-start gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ocean-50 text-sm font-extrabold text-ocean-700">{row.preferredName.slice(0, 1)}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-extrabold">{row.preferredName}</h3><Badge tone={row.state === "pickup_requested" ? "warning" : row.state === "present" ? "success" : "info"}>{stateLabels[row.state]}</Badge></div><p className="mt-1 text-sm text-slate-500">Attendance revision {row.revision} · classroom {currentRoom?.name ?? row.classroomId}</p><div className="mt-4 flex flex-wrap gap-2">{row.state === "checked_in" && canArrive ? <Button disabled={busy === row.childId} onClick={() => void transition(row, "confirm_handoff")} size="sm" variant="ocean"><UserRoundCheck aria-hidden="true" className="size-4" /> Confirm physical arrival</Button> : null}{row.state === "present" && canPickup ? <Button disabled={Boolean(busy)} onClick={() => void transition(row, "request_pickup")} size="sm" variant="secondary"><Baby aria-hidden="true" className="size-4" /> Request pickup</Button> : null}{row.state === "pickup_requested" && (canPickup || admin) ? <Link className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-ink px-3 text-sm font-semibold text-white" href={`/pickup?service=${service?.id ?? ""}&child=${row.childId}`}>Verify credential</Link> : null}</div><div className="mt-4 grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"><label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-slate-500">Transfer to<select className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 text-sm font-normal normal-case tracking-normal" disabled={!canTransfer || Boolean(busy)} onChange={(event) => setTransferTo(event.target.value)} value={transferTo}><option value="">Choose classroom</option>{visibleRooms.filter((room) => room.id !== row.classroomId).map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}</select></label><label className="grid gap-1 text-xs font-bold uppercase tracking-wide text-slate-500">Reason<input className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 text-sm font-normal normal-case tracking-normal" disabled={!canTransfer || Boolean(busy)} onChange={(event) => setTransferReason(event.target.value)} placeholder="Room or care need" value={transferReason} /></label><Button disabled={!canTransfer || Boolean(busy) || !transferTo || transferReason.trim().length < 3} onClick={() => void transfer(row)} size="sm" variant="secondary">Transfer</Button></div></div></div></article>)}
          {rows.length === 0 ? <p className="p-6 text-sm text-slate-600">No attendance records are currently assigned to this room.</p> : null}
        </div>
      </Card>
      <aside className="space-y-5"><Card className="p-5"><h2 className="font-extrabold">Room status</h2><dl className="mt-4 space-y-4"><div className="flex items-center justify-between"><dt className="text-sm text-slate-500">Physically present</dt><dd className="font-extrabold">{physicalCount}</dd></div><div className="flex items-center justify-between"><dt className="text-sm text-slate-500">Awaiting handoff</dt><dd className="font-extrabold">{rows.filter((row) => row.state === "checked_in").length}</dd></div><div className="flex items-center justify-between"><dt className="text-sm text-slate-500">Capacity</dt><dd className="font-extrabold">{physicalCount} / {currentRoom?.maximumCapacity ?? "—"}</dd></div></dl></Card><Card className="border-amber-200 bg-amber-50 p-5 shadow-none"><AlertTriangle aria-hidden="true" className="mb-3 size-5 text-amber-700" /><h2 className="font-extrabold text-amber-900">Safeguarding state</h2><p className="mt-2 text-sm leading-6 text-amber-800">Transfers use the current attendance revision and a transaction. Checkout stays in the secure staff panel.</p></Card></aside>
    </div>
  );
}

function PreviewClassroomRoster() {
  const [states, setStates] = useState<Record<string, AttendanceState>>(
    Object.fromEntries(demoRoster.map((child) => [child.id, child.state]))
  );
  const [headcount, setHeadcount] = useState<number | null>(null);

  const presentCount = useMemo(
    () => Object.values(states).filter((state) => state === "present" || state === "pickup_requested").length,
    [states]
  );

  function transition(childId: string, action: "confirm_handoff" | "request_pickup") {
    setStates((current) => {
      const next = getNextAttendanceState(current[childId] ?? null, action);
      return next ? { ...current, [childId]: next } : current;
    });
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-extrabold">Preschool</h2>
              <Badge tone="warning">1 staff needed</Badge>
            </div>
            <p className="mt-1 text-sm text-slate-500">Room 108 · Live synthetic roster</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setHeadcount(presentCount)} variant="secondary">
              <ClipboardCheck aria-hidden="true" className="size-4" /> Headcount
            </Button>
            <Button asChild variant="ocean">
              <Link href="/classrooms/assistance">
                <MessageSquareWarning aria-hidden="true" className="size-4" /> Request parent
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/classrooms/incidents">
                <FileWarning aria-hidden="true" className="size-4" /> Report incident
              </Link>
            </Button>
          </div>
        </div>

        {headcount !== null ? (
          <div className="flex items-center justify-between gap-4 border-b border-emerald-100 bg-emerald-50 px-5 py-4 text-sm text-emerald-800 sm:px-6">
            <span className="flex items-center gap-2 font-bold">
              <ShieldCheck aria-hidden="true" className="size-4" /> Headcount recorded: {headcount} children
            </span>
            <button className="font-bold underline underline-offset-4" onClick={() => setHeadcount(null)} type="button">
              Dismiss
            </button>
          </div>
        ) : null}

        <div className="divide-y divide-slate-100">
          {demoRoster.map((child) => {
            const state = states[child.id] ?? child.state;
            const awaiting = state === "checked_in";
            const pickup = state === "pickup_requested";
            return (
              <article className="p-5 sm:p-6" key={child.id}>
                <div className="flex items-start gap-3 sm:gap-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ocean-50 text-sm font-extrabold text-ocean-700">
                    {child.displayName.split(" ").slice(-1)[0]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-extrabold">{child.displayName}</h3>
                      <Badge tone={pickup ? "warning" : awaiting ? "info" : "success"}>
                        {stateLabels[state]}
                      </Badge>
                      {child.alert ? (
                        <Badge tone="danger">
                          <AlertTriangle aria-hidden="true" className="mr-1 size-3" /> {child.alert}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-slate-500">
                      Checked in {child.checkedInAt} · {child.guardianStatus}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {awaiting ? (
                        <Button onClick={() => transition(child.id, "confirm_handoff")} size="sm" variant="ocean">
                          <UserRoundCheck aria-hidden="true" className="size-4" /> Confirm arrival
                        </Button>
                      ) : null}
                      {state === "present" ? (
                        <Button onClick={() => transition(child.id, "request_pickup")} size="sm" variant="secondary">
                          <Baby aria-hidden="true" className="size-4" /> Request pickup
                        </Button>
                      ) : null}
                      {pickup ? (
                        <Button size="sm" variant="primary">
                          <Check aria-hidden="true" className="size-4" /> Verify credential
                        </Button>
                      ) : null}
                      <Button aria-label={`Transfer ${child.displayName}`} size="sm" variant="ghost">
                        <MoveRight aria-hidden="true" className="size-4" /> Transfer
                      </Button>
                      <Button aria-label={`More actions for ${child.displayName}`} size="icon" variant="ghost">
                        <MoreHorizontal aria-hidden="true" className="size-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </Card>

      <aside className="space-y-5">
        <Card className="p-5">
          <h2 className="font-extrabold">Room status</h2>
          <dl className="mt-4 space-y-4">
            {[
              ["Physically present", presentCount],
              ["Awaiting handoff", Object.values(states).filter((state) => state === "checked_in").length],
              ["Volunteers", "3 / 4"],
              ["Capacity", "14 / 18"]
            ].map(([label, value]) => (
              <div className="flex items-center justify-between" key={label as string}>
                <dt className="text-sm text-slate-500">{label as string}</dt>
                <dd className="font-extrabold">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card className="border-amber-200 bg-amber-50 p-5 shadow-none">
          <AlertTriangle aria-hidden="true" className="mb-3 size-5 text-amber-700" />
          <h2 className="font-extrabold text-amber-900">Below staffing target</h2>
          <p className="mt-2 text-sm leading-6 text-amber-800">
            One cleared preschool volunteer is needed to meet the configured ratio.
          </p>
          <Button className="mt-4" size="sm" variant="secondary">
            Find eligible volunteer
          </Button>
        </Card>
      </aside>
    </div>
  );
}

export function ClassroomRoster() {
  return isFirebaseConfigured() && getConfiguredOrganizationId() ? <LiveClassroomRoster /> : <PreviewClassroomRoster />;
}
