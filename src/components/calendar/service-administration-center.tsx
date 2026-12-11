"use client";

import { permissionsForRoles, roles as roleValues, type Permission, type Role } from "@griggs-kids/domain";
import { collection, doc, onSnapshot, orderBy, query } from "firebase/firestore";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarPlus, Check, CircleAlert, Clock3, Loader2, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, getFirebaseServices } from "@/lib/firebase/client";
import {
  cancelServiceInstanceCommand,
  closeServiceInstanceCommand,
  saveServiceDefinitionCommand
} from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

type ServiceDefinitionRow = {
  id: string;
  name: string;
  status: "draft" | "active" | "archived";
  kind: "one_time" | "recurring";
  timeZone: string;
  startDate: string;
  startTime: string;
  recurrence?: { frequency: "weekly"; weekday: number; interval: number } | null;
  classroomIds: string[];
};

type ServiceInstanceRow = {
  id: string;
  name: string;
  status: "scheduled" | "open" | "closed" | "cancelled";
  startsAt?: { toDate?: () => Date };
  sourceDefinitionId?: string | null;
};

const initialForm = {
  name: "",
  status: "draft" as const,
  kind: "recurring" as const,
  timeZone: "America/New_York",
  startDate: "2026-12-13",
  endDate: "2027-06-27",
  startTime: "10:00",
  durationMinutes: 90,
  weekday: 7,
  interval: 1,
  classroomIds: [] as string[],
  preCheckInOpenMinutesBefore: 10080,
  checkInOpenMinutesBefore: 90,
  checkInCloseMinutesAfter: 120,
  pickupOpenMinutesAfter: -5,
  pickupCloseMinutesAfter: 180,
  lateArrivalPolicy: "staff_review" as const,
  administrativeExceptionsAllowed: false
};
type ServiceForm = Omit<typeof initialForm, "status" | "kind" | "lateArrivalPolicy"> & {
  status: "draft" | "active" | "archived";
  kind: "one_time" | "recurring";
  lateArrivalPolicy: "allow" | "staff_review" | "deny";
};

function formatInstanceDate(instance: ServiceInstanceRow): string {
  const date = instance.startsAt?.toDate?.();
  return date ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date) : "Date pending";
}

export function LiveServiceAdministration() {
  const organizationId = getConfiguredOrganizationId();
  const { auth, db } = getFirebaseServices();
  const [definitions, setDefinitions] = useState<ServiceDefinitionRow[]>([]);
  const [instances, setInstances] = useState<ServiceInstanceRow[]>([]);
  const [classrooms, setClassrooms] = useState<Array<{ id: string; name: string; status: string }>>([]);
  const [permissions, setPermissions] = useState<Set<Permission>>(new Set());
  const [form, setForm] = useState<ServiceForm>(initialForm);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyInstance, setBusyInstance] = useState<string | null>(null);
  const defaultApplied = useRef(false);
  const pendingCommands = useRef(new Map<string, string>());

  useEffect(() => {
    if (!organizationId) return;
    const stopDefinitions = onSnapshot(collection(db, "organizations", organizationId, "serviceDefinitions"), (snapshot) => {
      setDefinitions(snapshot.docs.map((item) => ({ id: item.id, ...(item.data() as Omit<ServiceDefinitionRow, "id">) })));
    }, () => setError("Service definitions could not be loaded."));
    const stopInstances = onSnapshot(query(collection(db, "organizations", organizationId, "serviceInstances"), orderBy("startsAt", "desc")), (snapshot) => {
      setInstances(snapshot.docs.map((item) => ({ id: item.id, ...(item.data() as Omit<ServiceInstanceRow, "id">) })));
    }, () => setError("Upcoming service instances could not be loaded."));
    const stopClassrooms = onSnapshot(collection(db, "organizations", organizationId, "classrooms"), (snapshot) => {
      setClassrooms(snapshot.docs.map((item) => ({ id: item.id, name: String(item.get("name") ?? item.id), status: String(item.get("status") ?? "unknown") })));
    }, () => setError("Classrooms could not be loaded."));
    const stopOrganization = onSnapshot(doc(db, "organizations", organizationId), (snapshot) => {
      if (defaultApplied.current || !snapshot.exists()) return;
      const stored = snapshot.get("settings.defaultService") as Partial<typeof initialForm> | undefined;
      defaultApplied.current = true;
      if (!stored) return;
      setForm((current) => ({
        ...current,
        timeZone: String(snapshot.get("timeZone") ?? current.timeZone),
        startTime: typeof stored.startTime === "string" ? stored.startTime : current.startTime,
        durationMinutes: typeof stored.durationMinutes === "number" ? stored.durationMinutes : current.durationMinutes,
        checkInOpenMinutesBefore: typeof stored.checkInOpenMinutesBefore === "number" ? stored.checkInOpenMinutesBefore : current.checkInOpenMinutesBefore,
        checkInCloseMinutesAfter: typeof stored.checkInCloseMinutesAfter === "number" ? stored.checkInCloseMinutesAfter : current.checkInCloseMinutesAfter,
        pickupOpenMinutesAfter: typeof stored.pickupOpenMinutesAfter === "number" ? stored.pickupOpenMinutesAfter : current.pickupOpenMinutesAfter,
        pickupCloseMinutesAfter: typeof stored.pickupCloseMinutesAfter === "number" ? stored.pickupCloseMinutesAfter : current.pickupCloseMinutesAfter
      }));
    }, () => setError("Organization service defaults could not be loaded."));
    const stopMembership = auth.currentUser
      ? onSnapshot(doc(db, "organizations", organizationId, "members", auth.currentUser.uid), (snapshot) => {
          const validRoles = ((snapshot.get("roles") as string[] | undefined) ?? []).filter((role): role is Role => roleValues.includes(role as Role));
          setPermissions(permissionsForRoles(validRoles));
        })
      : () => undefined;
    return () => { stopDefinitions(); stopInstances(); stopClassrooms(); stopOrganization(); stopMembership(); };
  }, [auth.currentUser, db, organizationId]);

  const canManage = permissions.has("schedules.manage");
  const upcoming = useMemo(() => instances.slice(0, 12), [instances]);

  function selectDefinition(definition: ServiceDefinitionRow) {
    setSelectedId(definition.id);
    setForm({
      ...initialForm,
      ...definition,
      endDate: definition.startDate,
      weekday: definition.recurrence?.weekday ?? initialForm.weekday,
      interval: definition.recurrence?.interval ?? 1,
      classroomIds: definition.classroomIds ?? []
    });
    setMessage(null);
    setError(null);
  }

  async function save() {
    if (!organizationId || !form.name.trim()) {
      setError("Name the service before saving.");
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const idempotencyKey = pendingCommands.current.get(`service-save:${selectedId ?? "new"}:${form.startDate}:${form.startTime}`) ?? crypto.randomUUID();
      const signature = `service-save:${selectedId ?? "new"}:${form.startDate}:${form.startTime}`;
      pendingCommands.current.set(signature, idempotencyKey);
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        command: "save_service_definition",
        idempotencyKey,
        execute: (key) => saveServiceDefinitionCommand({
        organizationId,
        serviceDefinitionId: selectedId ?? undefined,
        idempotencyKey: key,
        definition: {
          name: form.name.trim(),
          status: form.status,
          kind: form.kind,
          timeZone: form.timeZone,
          startDate: form.startDate,
          endDate: form.endDate || null,
          startTime: form.startTime,
          durationMinutes: Number(form.durationMinutes),
          recurrence: form.kind === "recurring" ? { frequency: "weekly", weekday: Number(form.weekday), interval: Number(form.interval) } : null,
          exceptions: [],
          windows: {
            preCheckInOpenMinutesBefore: Number(form.preCheckInOpenMinutesBefore),
            checkInOpenMinutesBefore: Number(form.checkInOpenMinutesBefore),
            checkInCloseMinutesAfter: Number(form.checkInCloseMinutesAfter),
            pickupOpenMinutesAfter: Number(form.pickupOpenMinutesAfter),
            pickupCloseMinutesAfter: Number(form.pickupCloseMinutesAfter)
          },
          classroomIds: form.classroomIds,
          lateArrivalPolicy: form.lateArrivalPolicy,
          administrativeExceptionsAllowed: form.administrativeExceptionsAllowed
        }
        })
      });
      if (outcome.status === "unknown") { setError("Service save outcome is unknown. Refresh the service list before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      const result = outcome.value;
      setSelectedId(result.serviceDefinitionId);
      setMessage(`${result.generatedCount} immutable service occurrence${result.generatedCount === 1 ? "" : "s"} prepared.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The service could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(instance: ServiceInstanceRow, action: "cancel" | "close") {
    if (!organizationId) return;
    setBusyInstance(instance.id);
    setError(null);
    try {
      const signature = `service-${action}:${instance.id}`;
      const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
      pendingCommands.current.set(signature, idempotencyKey);
      const outcome = await executeWithOutcomeRecovery({
        organizationId,
        command: action === "cancel" ? "service_instance_cancel" : "service_instance_close",
        idempotencyKey,
        execute: (key) => action === "cancel"
          ? cancelServiceInstanceCommand({ organizationId, serviceInstanceId: instance.id, idempotencyKey: key, reason: "Service cancellation confirmed in administration." })
          : closeServiceInstanceCommand({ organizationId, serviceInstanceId: instance.id, idempotencyKey: key, reason: "Service closure confirmed in administration." })
      });
      if (outcome.status === "unknown") { setError(`${instance.name}: ${action} outcome is unknown. Review the service state before retrying with the same operation identifier.`); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setMessage(`${instance.name} is ${action === "close" ? "closed" : "cancelled"}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : `The service could not be ${action}led.`);
    } finally {
      setBusyInstance(null);
    }
  }

  if (!canManage) {
    return <Card className="mx-auto max-w-5xl p-6"><div className="flex items-start gap-3"><CircleAlert className="mt-0.5 size-5 text-slate-500" /><div><h2 className="font-extrabold">Service schedule</h2><p className="mt-1 text-sm text-slate-600">Your account can view service availability but cannot change scheduling configuration.</p></div></div></Card>;
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 p-5 sm:p-6"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-ocean-700">Authoritative configuration</p><h2 className="mt-1 text-xl font-extrabold">Service definition</h2><p className="mt-1 text-sm text-slate-500">Future instances receive an immutable time-zone and classroom snapshot.</p></div><CalendarPlus className="size-5 text-ocean-600" /></div></div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <label className="sm:col-span-2"><span className="label">Service name</span><input className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Sunday morning" /></label>
          <label><span className="label">Status</span><select className="input" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as typeof form.status })}><option value="draft">Draft</option><option value="active">Active</option><option value="archived">Archived</option></select></label>
          <label><span className="label">Type</span><select className="input" value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as typeof form.kind })}><option value="recurring">Weekly recurring</option><option value="one_time">One-time</option></select></label>
          <label><span className="label">First date</span><input className="input" type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} /></label>
          <label><span className="label">End date</span><input className="input" type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} /></label>
          <label><span className="label">Local start time</span><input className="input" type="time" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} /></label>
          <label><span className="label">Time zone</span><input className="input" value={form.timeZone} onChange={(event) => setForm({ ...form, timeZone: event.target.value })} /></label>
          {form.kind === "recurring" ? <><label><span className="label">Weekday</span><select className="input" value={form.weekday} onChange={(event) => setForm({ ...form, weekday: Number(event.target.value) })}>{[[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"], [7, "Sunday"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label><span className="label">Every N weeks</span><input className="input" min="1" max="4" type="number" value={form.interval} onChange={(event) => setForm({ ...form, interval: Number(event.target.value) })} /></label></> : null}
          <label><span className="label">Duration (minutes)</span><input className="input" min="15" max="720" type="number" value={form.durationMinutes} onChange={(event) => setForm({ ...form, durationMinutes: Number(event.target.value) })} /></label>
          <label><span className="label">Late arrivals</span><select className="input" value={form.lateArrivalPolicy} onChange={(event) => setForm({ ...form, lateArrivalPolicy: event.target.value as typeof form.lateArrivalPolicy })}><option value="allow">Allow</option><option value="staff_review">Staff review</option><option value="deny">Deny</option></select></label>
          <fieldset className="sm:col-span-2"><legend className="label">Available classrooms</legend><div className="grid gap-2 sm:grid-cols-2">{classrooms.filter((room) => room.status === "active").map((room) => <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm" key={room.id}><input checked={form.classroomIds.includes(room.id)} type="checkbox" onChange={(event) => setForm({ ...form, classroomIds: event.target.checked ? [...form.classroomIds, room.id] : form.classroomIds.filter((id) => id !== room.id) })} />{room.name}</label>)}</div></fieldset>
          <fieldset className="sm:col-span-2"><legend className="label">Operational windows (minutes)</legend><div className="grid gap-4 sm:grid-cols-2"><label><span className="sr-only">Pre-check-in opens before</span><input className="input" type="number" value={form.preCheckInOpenMinutesBefore} onChange={(event) => setForm({ ...form, preCheckInOpenMinutesBefore: Number(event.target.value) })} /><small className="field-help">Pre-check-in opens before start</small></label><label><span className="sr-only">Check-in opens before</span><input className="input" type="number" value={form.checkInOpenMinutesBefore} onChange={(event) => setForm({ ...form, checkInOpenMinutesBefore: Number(event.target.value) })} /><small className="field-help">On-site check-in opens before start</small></label><label><span className="sr-only">Check-in closes after</span><input className="input" type="number" value={form.checkInCloseMinutesAfter} onChange={(event) => setForm({ ...form, checkInCloseMinutesAfter: Number(event.target.value) })} /><small className="field-help">Check-in closes after start</small></label><label><span className="sr-only">Pickup closes after</span><input className="input" type="number" value={form.pickupCloseMinutesAfter} onChange={(event) => setForm({ ...form, pickupCloseMinutesAfter: Number(event.target.value) })} /><small className="field-help">Pickup closes after start</small></label></div></fieldset>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 p-5 sm:p-6"><Button onClick={() => { setSelectedId(null); setForm(initialForm); setMessage(null); setError(null); }} variant="secondary">New definition</Button><Button disabled={saving} onClick={() => void save()} variant="ocean">{saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Save service</Button>{message ? <span className="text-sm font-semibold text-emerald-700">{message}</span> : null}{error ? <span className="text-sm font-semibold text-red-700" role="alert">{error}</span> : null}</div>
      </Card>
      <div className="space-y-6"><Card className="p-5"><h2 className="font-extrabold">Definitions</h2><div className="mt-3 space-y-2">{definitions.length ? definitions.map((definition) => <button className={`flex w-full items-center justify-between rounded-xl border p-3 text-left text-sm ${selectedId === definition.id ? "border-ocean-500 bg-ocean-50" : "border-slate-200"}`} key={definition.id} onClick={() => selectDefinition(definition)}><span><span className="block font-bold">{definition.name}</span><span className="text-xs text-slate-500">{definition.kind === "recurring" ? "Weekly" : "One-time"} · {definition.timeZone}</span></span><Badge tone={definition.status === "active" ? "success" : "neutral"}>{definition.status}</Badge></button>) : <p className="text-sm text-slate-500">No definitions yet.</p>}</div></Card><Card className="p-5"><h2 className="font-extrabold">Upcoming instances</h2><div className="mt-3 space-y-3">{upcoming.length ? upcoming.map((instance) => <div className="rounded-xl border border-slate-200 p-3" key={instance.id}><div className="flex items-start justify-between gap-2"><div><p className="font-bold">{instance.name}</p><p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><Clock3 className="size-3.5" />{formatInstanceDate(instance)}</p></div><Badge tone={instance.status === "open" ? "success" : instance.status === "cancelled" ? "danger" : "neutral"}>{instance.status}</Badge></div>{instance.status !== "closed" && instance.status !== "cancelled" ? <div className="mt-3 flex gap-2"><Button disabled={busyInstance === instance.id} onClick={() => void changeStatus(instance, "close")} size="sm" variant="secondary">Close</Button><Button disabled={busyInstance === instance.id} onClick={() => void changeStatus(instance, "cancel")} size="sm" variant="ghost"><X className="size-3.5" />Cancel</Button></div> : null}</div>) : <p className="text-sm text-slate-500">Save an active definition to generate immutable occurrences.</p>}</div></Card></div>
    </div>
  );
}
