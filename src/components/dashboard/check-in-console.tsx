"use client";

import {
  Check,
  CircleHelp,
  Laptop,
  Printer,
  QrCode,
  ScanLine,
  Search,
  Smartphone,
  UserRoundPlus
} from "lucide-react";
import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { useRef, useState } from "react";
import { useEffect, useMemo } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  getConfiguredOrganizationId,
  getFirebaseServices,
  isFirebaseConfigured
} from "@/lib/firebase/client";
import { getAuthorizedClassroomsCommand, getClassroomRosterCommand, transitionAttendanceCommand } from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

type LiveQueueRow = {
  childId: string;
  preferredName: string;
  classroomId: string;
  classroomName: string;
  state: "pre_checked_in" | "checked_in" | "present" | "pickup_requested";
  revision: number;
};

const liveStateLabels = {
  pre_checked_in: "Pre-check-in only",
  checked_in: "Awaiting physical handoff",
  present: "Physical arrival confirmed",
  pickup_requested: "Pickup requested"
} as const;

function LiveCheckInConsole() {
  const organizationId = getConfiguredOrganizationId();
  const [userId, setUserId] = useState<string | null>(null);
  const [admin, setAdmin] = useState(false);
  const [assignedRoomIds, setAssignedRoomIds] = useState<string[]>([]);
  const [services, setServices] = useState<Array<{ id: string; name: string; status: string }>>([]);
  const [serviceId, setServiceId] = useState("");
  const [rooms, setRooms] = useState<Array<{ id: string; name: string }>>([]);
  const [rows, setRows] = useState<LiveQueueRow[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [queryText, setQueryText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const pendingCommands = useRef(new Map<string, string>());

  useEffect(() => {
    if (!organizationId) return;
    const { auth, db } = getFirebaseServices();
    let stopMembership: (() => void) | undefined;
    let stopServices: (() => void) | undefined;
    let stopRooms: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopMembership?.(); stopServices?.(); stopRooms?.();
      setUserId(user?.uid ?? null); setRows([]); setServices([]); setRooms([]);
      setNames({});
      setAssignedRoomIds([]); setAdmin(false); setServiceId("");
      if (!user) return;
      stopMembership = onSnapshot(doc(db, "organizations", organizationId, "members", user.uid), (member) => {
        const roles = (member.get("roles") as string[] | undefined) ?? [];
        const active = member.exists() && member.get("status") === "active";
        setAdmin(active && roles.some((role) => role === "organization_owner" || role === "ministry_admin"));
        setAssignedRoomIds(active ? ((member.get("assignedClassroomIds") as string[] | undefined) ?? []) : []);
        if (!active) { setError("Active staff membership is required for the live check-in desk."); return; }
        setError(null);
        stopServices?.(); stopRooms?.();
        stopServices = onSnapshot(collection(db, "organizations", organizationId, "serviceInstances"), (snapshot) => {
          const next = snapshot.docs
            .map((item) => ({ id: item.id, name: String(item.get("name") ?? item.id), status: String(item.get("status") ?? "unknown") }))
            .filter((item) => item.status !== "cancelled");
          setServices(next);
          setServiceId((current) => next.some((item) => item.id === current) ? current : next.find((item) => item.status === "open")?.id ?? next[0]?.id ?? "");
        }, () => setError("Service information is unavailable."));
        stopRooms = () => undefined;
        void getAuthorizedClassroomsCommand({ organizationId }).then(({ classrooms }) => setRooms(classrooms)).catch(() => setError("Classroom configuration is unavailable."));
      }, () => setError("Live check-in access could not be verified."));
    });
    return () => { stopAuth(); stopMembership?.(); stopServices?.(); stopRooms?.(); };
  }, [organizationId]);

  const visibleRooms = useMemo(() => admin ? rooms : rooms.filter((room) => assignedRoomIds.includes(room.id)), [admin, assignedRoomIds, rooms]);

  useEffect(() => {
    if (!organizationId || !userId || !serviceId || visibleRooms.length === 0) { setRows([]); return; }
    const { db } = getFirebaseServices();
    const stops: Array<() => void> = [];
    const rowsByRoom = new Map<string, LiveQueueRow[]>();
    const publish = () => setRows(Array.from(rowsByRoom.values()).flat().sort((a, b) => a.preferredName.localeCompare(b.preferredName)));
    for (const room of visibleRooms) {
      const attendance = collection(db, "organizations", organizationId, "serviceInstances", serviceId, "attendance");
      stops.push(onSnapshot(query(attendance, where("classroomId", "==", room.id)), (snapshot) => {
        rowsByRoom.set(room.id, snapshot.docs.flatMap((item) => {
          const state = String(item.get("state") ?? "") as LiveQueueRow["state"];
          if (!["pre_checked_in", "checked_in", "present", "pickup_requested"].includes(state)) return [];
          return [{ childId: item.id, preferredName: "Child", classroomId: room.id, classroomName: room.name, state, revision: Number(item.get("revision") ?? 0) }];
        }));
        publish();
      }, () => setError("The live arrival queue is unavailable.")));
    }
    return () => stops.forEach((stop) => stop());
  }, [admin, assignedRoomIds, organizationId, serviceId, userId, visibleRooms]);

  useEffect(() => {
    if (!organizationId || !userId || !serviceId || visibleRooms.length === 0) return;
    let cancelled = false;
    void Promise.all(visibleRooms.map((room) => getClassroomRosterCommand({ organizationId, serviceInstanceId: serviceId, classroomId: room.id })))
      .then((projections) => {
        if (cancelled) return;
        setNames(Object.fromEntries(projections.flatMap((projection) => projection.rows.map((row) => [row.childId, row.preferredName]))));
      })
      .catch(() => { if (!cancelled) setError("The authorized roster projection is unavailable."); });
    return () => { cancelled = true; };
  }, [organizationId, serviceId, userId, visibleRooms]);

  async function advance(row: LiveQueueRow) {
    if (!organizationId || !serviceId || busy || !["pre_checked_in", "checked_in"].includes(row.state)) return;
    const action = row.state === "pre_checked_in" ? "arrive_on_site" : "confirm_handoff";
    setBusy(row.childId); setError(null); setMessage(null);
    const signature = `arrival:${serviceId}:${row.childId}:${action}`;
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
    pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        serviceInstanceId: serviceId,
        command: "transition_attendance",
        idempotencyKey,
        execute: (key) => transitionAttendanceCommand({ organizationId, serviceInstanceId: serviceId, childId: row.childId, action, classroomId: row.classroomId, idempotencyKey: key })
      });
      if (outcome.status === "unknown") { setError("The arrival outcome is unknown. Review the live queue before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setMessage(action === "arrive_on_site" ? "On-site check-in recorded; physical handoff remains pending." : "Physical classroom arrival confirmed; roster listeners will update.");
    } catch { setError("The attendance record changed or this action is not authorized. Review the live row before retrying."); }
    finally { setBusy(null); }
  }

  if (!userId || visibleRooms.length === 0) return <Card className="p-6 text-sm text-slate-600">No assigned live check-in rooms are available for this account.</Card>;
  const filteredRows = rows.map((row) => ({ ...row, preferredName: names[row.childId] ?? row.preferredName })).filter((row) => `${row.preferredName} ${row.classroomName}`.toLowerCase().includes(queryText.toLowerCase()));
  return <div className="space-y-5">
    <Card className="p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-extrabold">Live arrival queue</h2><Badge tone="success">Firestore live</Badge></div><p className="mt-1 text-sm text-slate-500">Pre-check-in is not physical attendance. Every transition is reauthorized by the server.</p></div><label className="grid gap-2 text-sm font-bold">Service<select className="min-h-11 rounded-xl border border-slate-200 bg-white px-3" onChange={(event) => setServiceId(event.target.value)} value={serviceId}>{services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.status}</option>)}</select></label></div>
      {message ? <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800" role="status">{message}</p> : null}
      {error ? <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800" role="alert">{error}</p> : null}
    </Card>
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"><div><h2 className="text-lg font-extrabold">Arrival queue</h2><p className="mt-1 text-sm text-slate-500">{filteredRows.length} active synthetic attendance record{filteredRows.length === 1 ? "" : "s"}</p></div><label className="relative block sm:w-72"><span className="sr-only">Search live arrival records</span><Search aria-hidden="true" className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" /><input className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm outline-none focus:border-ocean-500 focus:ring-4 focus:ring-ocean-100" onChange={(event) => setQueryText(event.target.value)} placeholder="Search child or room" type="search" value={queryText} /></label></div>
      <div className="divide-y divide-slate-100">{filteredRows.map((row) => <article className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6" key={row.childId}><span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ocean-50 text-sm font-extrabold text-ocean-700">{row.preferredName.slice(0, 1)}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{row.preferredName}</h3><Badge tone={row.state === "pickup_requested" ? "warning" : row.state === "present" ? "success" : "info"}>{liveStateLabels[row.state]}</Badge></div><p className="mt-1 text-sm text-slate-500">{row.classroomName} · attendance revision {row.revision}</p></div><div className="flex flex-wrap gap-2">{row.state === "pre_checked_in" && admin ? <Button disabled={busy === row.childId} onClick={() => void advance(row)} size="sm" variant="secondary"><Check aria-hidden="true" className="size-4" /> Record on-site check-in</Button> : null}{row.state === "checked_in" && (admin || visibleRooms.some((room) => room.id === row.classroomId)) ? <Button disabled={busy === row.childId} onClick={() => void advance(row)} size="sm" variant="ocean"><Check aria-hidden="true" className="size-4" /> Confirm physical arrival</Button> : null}{row.state === "pickup_requested" ? <Button asChild size="sm" variant="secondary"><a href={`/pickup?service=${serviceId}&child=${row.childId}`}>Open secure pickup</a></Button> : null}</div></article>)}{filteredRows.length === 0 ? <p className="p-6 text-sm text-slate-600">No active arrival records match this service and room scope.</p> : null}</div>
    </Card>
  </div>;
}

const methods = [
  {
    id: "mobile",
    icon: Smartphone,
    title: "On-site mobile",
    detail: "Scan today’s short-lived QR code. Physical handoff still requires staff confirmation.",
    action: "Show arrival QR"
  },
  {
    id: "kiosk",
    icon: Laptop,
    title: "Self-service kiosk",
    detail: "Start a privacy-resetting session on a registered device.",
    action: "Open kiosk session"
  },
  {
    id: "staff",
    icon: UserRoundPlus,
    title: "Staff-assisted",
    detail: "Resolve exceptions, register a guest, or reprint labels with an audit note.",
    action: "Assist a family"
  }
];

const initialQueue = [
  { id: "demo-a", family: "Demo Household 01", children: 2, time: "9:48 AM", status: "awaiting" },
  { id: "demo-b", family: "Demo Household 02", children: 1, time: "9:51 AM", status: "awaiting" },
  { id: "demo-c", family: "Demo Household 03", children: 3, time: "9:53 AM", status: "labels" }
] as const;

function PreviewCheckInConsole() {
  const [selectedMethod, setSelectedMethod] = useState("mobile");
  const [query, setQuery] = useState("");
  const [completed, setCompleted] = useState<string[]>([]);

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="space-y-5">
        <Card className="p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold">Check-in method</h2>
              <p className="mt-1 text-sm text-slate-500">Sunday morning · arrival window closes at 10:20 AM</p>
            </div>
            <Badge tone="success">On-site check-in open</Badge>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {methods.map((method) => {
              const Icon = method.icon;
              const selected = selectedMethod === method.id;
              return (
                <button
                  aria-pressed={selected}
                  className={cn(
                    "min-h-52 rounded-2xl border p-5 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ocean-100",
                    selected
                      ? "border-ocean-500 bg-ocean-50"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  )}
                  key={method.id}
                  onClick={() => setSelectedMethod(method.id)}
                  type="button"
                >
                  <span
                    className={cn(
                      "mb-5 grid size-11 place-items-center rounded-xl",
                      selected ? "bg-ocean-600 text-white" : "bg-slate-100 text-slate-600"
                    )}
                  >
                    <Icon aria-hidden="true" className="size-5" />
                  </span>
                  <span className="block font-extrabold">{method.title}</span>
                  <span className="mt-2 block text-sm leading-6 text-slate-600">{method.detail}</span>
                  <span className="mt-4 flex items-center gap-1.5 text-sm font-bold text-ocean-700">
                    {selected ? <Check aria-hidden="true" className="size-4" /> : null}
                    {method.action}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <h2 className="text-lg font-extrabold">Arrival queue</h2>
              <p className="mt-1 text-sm text-slate-500">Pre-check-in does not count as attendance.</p>
            </div>
            <label className="relative block sm:w-72">
              <span className="sr-only">Search synthetic family records</span>
              <Search aria-hidden="true" className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm outline-none focus:border-ocean-500 focus:ring-4 focus:ring-ocean-100"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search demo records"
                type="search"
                value={query}
              />
            </label>
          </div>
          <div className="divide-y divide-slate-100">
            {initialQueue
              .filter((item) => item.family.toLowerCase().includes(query.toLowerCase()))
              .map((item) => {
                const isComplete = completed.includes(item.id);
                return (
                  <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6" key={item.id}>
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-slate-100 text-sm font-extrabold text-slate-600">
                      {item.children}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold">{item.family}</h3>
                        <Badge tone={isComplete ? "success" : item.status === "labels" ? "warning" : "info"}>
                          {isComplete ? "Handoff confirmed" : item.status === "labels" ? "Needs labels" : "Awaiting handoff"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm text-slate-500">
                        {item.children} {item.children === 1 ? "child" : "children"} · arrived {item.time}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button aria-label={`Print labels for ${item.family}`} size="icon" variant="secondary">
                        <Printer aria-hidden="true" className="size-4" />
                      </Button>
                      <Button
                        disabled={isComplete}
                        onClick={() => setCompleted((items) => [...items, item.id])}
                        variant="ocean"
                      >
                        <Check aria-hidden="true" className="size-4" />
                        {isComplete ? "Confirmed" : "Confirm handoff"}
                      </Button>
                    </div>
                  </div>
                );
              })}
          </div>
        </Card>
      </div>

      <aside className="space-y-5">
        <Card className="bg-ink p-6 text-white">
          <span className="mb-5 grid size-12 place-items-center rounded-2xl bg-white/10 text-sun">
            {selectedMethod === "mobile" ? (
              <QrCode aria-hidden="true" className="size-6" />
            ) : (
              <ScanLine aria-hidden="true" className="size-6" />
            )}
          </span>
          <h2 className="text-lg font-extrabold">Ready for arrivals</h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            The selected flow creates an awaiting-handoff record. A classroom leader must confirm physical arrival.
          </p>
          <Button className="mt-6 w-full bg-white text-ink hover:bg-slate-100">
            {methods.find((method) => method.id === selectedMethod)?.action}
          </Button>
        </Card>
        <Card className="p-5">
          <div className="flex gap-3">
            <CircleHelp aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ocean-600" />
            <div>
              <h2 className="font-extrabold">First-time visitor?</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Use staff-assisted guest registration. The kiosk never exposes existing household records.
              </p>
              <Button className="mt-4" size="sm" variant="secondary">
                Start guest registration
              </Button>
            </div>
          </div>
        </Card>
      </aside>
    </div>
  );
}

export function CheckInConsole() {
  return isFirebaseConfigured() ? <LiveCheckInConsole /> : <PreviewCheckInConsole />;
}
