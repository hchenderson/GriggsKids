"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, Clock3, Loader2, Search, ShieldCheck, UserRound, UserRoundPlus, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, isFirebaseConfigured } from "@/lib/firebase/client";
import {
  acceptVolunteerSubstituteCommand,
  generateVolunteerScheduleCommand,
  getVolunteerOperationsCommand,
  recordVolunteerAttendanceCommand,
  requestVolunteerSubstituteCommand,
  respondToVolunteerAssignmentCommand,
  saveVolunteerAssignmentCommand,
  saveVolunteerProfileCommand,
  saveVolunteerScheduleTemplateCommand,
  type VolunteerOperations
} from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function tone(status: string): "neutral" | "success" | "warning" | "danger" | "info" {
  if (["current", "accepted", "attended", "active"].includes(status)) return "success";
  if (["pending", "published", "open", "draft"].includes(status)) return "info";
  if (["expired", "rejected", "no_show", "inactive", "revoked"].includes(status)) return "danger";
  return "warning";
}

function formatDate(value: unknown): string {
  if (!value) return "—";
  const date = new Date(String(value));
  return Number.isNaN(date.valueOf()) ? "—" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function assignmentValue(assignment: Record<string, unknown>, key: string): string {
  return typeof assignment[key] === "string" ? String(assignment[key]) : "";
}

type ProfileForm = {
  displayName: string;
  email: string;
  phone: string;
  status: "active" | "inactive";
  clearanceStatus: "pending" | "current" | "expired" | "revoked";
  clearanceExpiresAt: string;
  assignedClassroomIds: string[];
  qualifications: string;
  training: string;
  unavailableDates: string;
  availabilityStart: string;
  availabilityEnd: string;
  availabilityWeekday: number;
};

function formForVolunteer(volunteer: VolunteerOperations["volunteers"][number]): ProfileForm {
  const firstAvailability = (volunteer.recurringAvailability[0] as { weekday?: number; startTime?: string; endTime?: string } | undefined);
  return {
    displayName: volunteer.displayName,
    email: volunteer.email,
    phone: volunteer.phone,
    status: volunteer.status === "inactive" ? "inactive" : "active",
    clearanceStatus: ["pending", "current", "expired", "revoked"].includes(volunteer.clearanceStatus) ? volunteer.clearanceStatus as ProfileForm["clearanceStatus"] : "pending",
    clearanceExpiresAt: volunteer.clearanceExpiresAt ? volunteer.clearanceExpiresAt.slice(0, 10) : "",
    assignedClassroomIds: volunteer.assignedClassroomIds,
    qualifications: volunteer.qualifications.map((item) => String((item as { name?: unknown }).name ?? "")).filter(Boolean).join(", "),
    training: volunteer.training.map((item) => String((item as { name?: unknown }).name ?? "")).filter(Boolean).join(", "),
    unavailableDates: volunteer.unavailableDates.join(", "),
    availabilityStart: firstAvailability?.startTime ?? "08:30",
    availabilityEnd: firstAvailability?.endTime ?? "12:30",
    availabilityWeekday: firstAvailability?.weekday ?? 7
  };
}

export function VolunteerManagementCenter() {
  const organizationId = getConfiguredOrganizationId();
  const [data, setData] = useState<VolunteerOperations | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [profile, setProfile] = useState<ProfileForm | null>(null);
  const [assignmentForm, setAssignmentForm] = useState({ volunteerId: "", serviceInstanceId: "", classroomId: "", role: "Classroom volunteer", status: "draft" as "draft" | "published" });
  const [templateForm, setTemplateForm] = useState({ volunteerId: "", classroomId: "", role: "Classroom volunteer", weekday: 7, startTime: "08:30", endTime: "12:30", startsOn: new Date().toISOString().slice(0, 10) });
  const [scheduleWindow, setScheduleWindow] = useState<"week" | "month">("week");
  const generationRange = { fromDate: new Date().toISOString().slice(0, 10), toDate: new Date(Date.now() + 56 * 86400000).toISOString().slice(0, 10) };
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pendingCommands = useRef(new Map<string, string>());

  const refresh = useCallback(async () => {
    if (!organizationId || !isFirebaseConfigured()) { setLoading(false); return; }
    try { setData(await getVolunteerOperationsCommand({ organizationId })); setError(null); } catch { setError("Volunteer records are unavailable or this account is not authorized."); } finally { setLoading(false); }
  }, [organizationId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const visibleVolunteers = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (data?.volunteers ?? []).filter((volunteer) => !needle || `${volunteer.displayName} ${volunteer.email} ${volunteer.clearanceStatus}`.toLowerCase().includes(needle));
  }, [data?.volunteers, search]);

  const selected = data?.volunteers.find((volunteer) => volunteer.id === selectedId) ?? null;
  const isAdmin = data?.viewer.administrator === true;
  const visibleAssignments = useMemo(() => {
    const now = Date.now();
    const horizon = now + (scheduleWindow === "week" ? 7 : 31) * 86400000;
    return (data?.assignments ?? []).filter((assignment) => {
      const start = assignment.serviceStartsAt ? new Date(assignment.serviceStartsAt).getTime() : Number.NaN;
      return Number.isFinite(start) && start >= now - 86400000 && start <= horizon;
    });
  }, [data?.assignments, scheduleWindow]);

  function selectVolunteer(volunteer: VolunteerOperations["volunteers"][number]) {
    setSelectedId(volunteer.id);
    setProfile(formForVolunteer(volunteer));
    setAssignmentForm((current) => ({ ...current, volunteerId: volunteer.id }));
    setTemplateForm((current) => ({ ...current, volunteerId: volunteer.id }));
    setMessage(null); setError(null);
  }

  async function saveProfile() {
    if (!organizationId || !selected || !profile) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const qualifications = isAdmin
        ? profile.qualifications.split(",").map((name) => name.trim()).filter(Boolean).map((name) => ({ name, classroomIds: profile.assignedClassroomIds, expiresAt: null }))
        : selected.qualifications as Array<{ name: string; classroomIds: string[]; expiresAt: string | null }>;
      const training = isAdmin
        ? profile.training.split(",").map((name) => name.trim()).filter(Boolean).map((name) => ({ name, completedAt: new Date().toISOString(), expiresAt: null }))
        : selected.training as Array<{ name: string; completedAt: string | null; expiresAt: string | null }>;
      await saveVolunteerProfileCommand({
        organizationId,
        userId: selected.id,
        expectedRevision: selected.revision,
        idempotencyKey: crypto.randomUUID(),
        profile: {
          displayName: profile.displayName.trim(), email: profile.email.trim(), phone: profile.phone.trim(), status: profile.status,
          clearanceStatus: profile.clearanceStatus,
          clearanceExpiresAt: profile.clearanceExpiresAt ? new Date(`${profile.clearanceExpiresAt}T23:59:59Z`).toISOString() : null,
          qualifications,
          training,
          recurringAvailability: [{ weekday: profile.availabilityWeekday, startTime: profile.availabilityStart, endTime: profile.availabilityEnd }],
          unavailableDates: profile.unavailableDates.split(",").map((date) => date.trim()).filter(Boolean),
          assignedClassroomIds: profile.assignedClassroomIds
        }
      });
      setMessage("Volunteer profile saved with an audit record."); await refresh();
    } catch { setError("Profile was not saved. Clearance, classroom approval, and revision checks are enforced on the server."); } finally { setBusy(false); }
  }

  async function saveAssignment() {
    if (!organizationId || !assignmentForm.volunteerId || !assignmentForm.serviceInstanceId || !assignmentForm.classroomId) return;
    const service = data?.services.find((item) => item.id === assignmentForm.serviceInstanceId);
    const classroom = data?.classrooms.find((item) => item.id === assignmentForm.classroomId);
    if (!service || !classroom) return;
    const end = new Date(new Date(service.startsAt).getTime() + 90 * 60 * 1000).toISOString();
    setBusy(true); setError(null); setMessage(null);
    try {
      await saveVolunteerAssignmentCommand({ organizationId, idempotencyKey: crypto.randomUUID(), assignment: { serviceInstanceId: service.id, classroomId: classroom.id, volunteerId: assignmentForm.volunteerId, role: assignmentForm.role.trim(), status: assignmentForm.status, serviceName: service.name, classroomName: classroom.name, serviceStartsAt: service.startsAt, serviceEndsAt: end, attendanceStatus: "unrecorded" } });
      setMessage(`${assignmentForm.status === "published" ? "Published" : "Drafted"} assignment. Eligibility and conflicts were checked server-side.`); await refresh();
    } catch { setError("Assignment was not saved. Check clearance, availability, room approval, service availability, and overlapping assignments."); } finally { setBusy(false); }
  }

  async function saveTemplate() {
    if (!organizationId || !templateForm.volunteerId || !templateForm.classroomId) return;
    setBusy(true); setError(null); setMessage(null);
    const templateSignature = `template:${templateForm.volunteerId}:${templateForm.classroomId}:${templateForm.weekday}:${templateForm.startTime}:${templateForm.endTime}:${templateForm.startsOn}`;
    const templateKey = pendingCommands.current.get(templateSignature) ?? crypto.randomUUID();
    pendingCommands.current.set(templateSignature, templateKey);
    try {
      const templateOutcome = await executeWithOutcomeRecovery({ organizationId, command: "save_volunteer_schedule_template", idempotencyKey: templateKey, execute: (key) => saveVolunteerScheduleTemplateCommand({ organizationId, volunteerId: templateForm.volunteerId, idempotencyKey: key, template: { classroomId: templateForm.classroomId, role: templateForm.role.trim(), weekday: templateForm.weekday, startTime: templateForm.startTime, endTime: templateForm.endTime, startsOn: templateForm.startsOn, endsOn: null, status: "active" } }) });
      if (templateOutcome.status === "unknown") { setError("Recurring template save outcome is unknown. Review the template list before retrying with the same operation identifier."); return; }
      if (templateOutcome.status === "rejected") throw templateOutcome.error;
      pendingCommands.current.delete(templateSignature);
      setMessage("Recurring schedule template saved. Generating eligible draft assignments for the next eight weeks…");
      await generateSchedule();
    } catch { setError("The recurring template was not saved. The volunteer must be approved for the selected classroom."); } finally { setBusy(false); }
  }

  async function generateSchedule() {
    if (!organizationId || generationRange.fromDate > generationRange.toDate) return;
    setBusy(true); setError(null); setMessage(null);
    const signature = `schedule-generation:${generationRange.fromDate}:${generationRange.toDate}`;
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
    pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({ organizationId, command: "generate_volunteer_schedule", idempotencyKey, execute: (key) => generateVolunteerScheduleCommand({ organizationId, fromDate: generationRange.fromDate, toDate: generationRange.toDate, idempotencyKey: key }) });
      if (outcome.status === "unknown") { setError("Schedule generation outcome is unknown. Refresh assignments before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setMessage(`Generated ${outcome.value.generated} draft assignment${outcome.value.generated === 1 ? "" : "s"}; ${outcome.value.existing} already existed and ${outcome.value.skipped.length} template occurrence${outcome.value.skipped.length === 1 ? " was" : "s were"} skipped.`);
      await refresh();
    } catch { setError("Recurring assignments were not generated. Review service availability, volunteer clearance, qualifications, and availability."); } finally { setBusy(false); }
  }

  async function respond(assignment: Record<string, unknown>, response: "accept" | "reject") {
    if (!organizationId || !data?.viewer.userId) return;
    setBusy(true); setError(null); setMessage(null);
    const signature = `assignment-response:${String(assignment.id)}:${Number(assignment.revision ?? 0)}:${response}`;
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
    pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({ organizationId, command: "respond_to_volunteer_assignment", idempotencyKey, execute: (key) => respondToVolunteerAssignmentCommand({ organizationId, assignmentId: String(assignment.id), expectedRevision: Number(assignment.revision ?? 0), response, idempotencyKey: key }) });
      if (outcome.status === "unknown") { setError("Assignment response outcome is unknown. Review the assignment before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setMessage(`Assignment ${response === "accept" ? "accepted" : "rejected"}.`); await refresh();
    } catch { setError("The assignment response was rejected because the assignment, clearance, or availability changed."); } finally { setBusy(false); }
  }

  async function requestSubstitute(assignment: Record<string, unknown>) {
    if (!organizationId) return;
    setBusy(true); setError(null); setMessage(null);
    const signature = `substitute-request:${String(assignment.id)}`;
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
    pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({ organizationId, command: "request_volunteer_substitute", idempotencyKey, execute: (key) => requestVolunteerSubstituteCommand({ organizationId, assignmentId: String(assignment.id), idempotencyKey: key, reason: "Synthetic schedule change request" }) });
      if (outcome.status === "unknown") { setError("Substitute request outcome is unknown. Review open requests before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setMessage("Substitute request submitted for administrative coordination."); await refresh();
    } catch { setError("A substitute request could not be opened for this assignment."); } finally { setBusy(false); }
  }

  async function acceptSubstitute(request: Record<string, unknown>) {
    if (!organizationId) return;
    setBusy(true); setError(null); setMessage(null);
    const signature = `substitute-accept:${String(request.id)}:${Number(request.revision ?? 1)}`;
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
    pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({ organizationId, command: "accept_volunteer_substitute", idempotencyKey, execute: (key) => acceptVolunteerSubstituteCommand({ organizationId, requestId: String(request.id), expectedRevision: Number(request.revision ?? 1), idempotencyKey: key }) });
      if (outcome.status === "unknown") { setError("Substitute acceptance outcome is unknown. Review the assignment and request before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setMessage("Substitute accepted transactionally; the open request is now closed."); await refresh();
    } catch { setError("This substitute was not accepted. Another volunteer may have claimed it or eligibility changed."); } finally { setBusy(false); }
  }

  async function recordAttendance(assignment: Record<string, unknown>, attendanceStatus: "attended" | "no_show") {
    if (!organizationId) return;
    setBusy(true); setError(null); setMessage(null);
    const signature = `volunteer-attendance:${String(assignment.id)}:${Number(assignment.revision ?? 0)}:${attendanceStatus}`;
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID();
    pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({ organizationId, command: "record_volunteer_attendance", idempotencyKey, execute: (key) => recordVolunteerAttendanceCommand({ organizationId, assignmentId: String(assignment.id), expectedRevision: Number(assignment.revision ?? 0), attendanceStatus, idempotencyKey: key }) });
      if (outcome.status === "unknown") { setError("Volunteer attendance outcome is unknown. Review participation history before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature);
      setMessage("Volunteer participation history updated with an audit record."); await refresh();
    } catch { setError("Participation was not recorded because the assignment changed or is no longer active."); } finally { setBusy(false); }
  }

  if (!isFirebaseConfigured() || !organizationId) return <Card className="p-6 text-sm text-slate-600">Connect the isolated local emulator or staging Firebase environment to use live volunteer management.</Card>;
  if (loading) return <Card className="p-6 text-sm text-slate-600">Loading authorized volunteer records…</Card>;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-2"><Badge tone="success">Live authorized scheduling</Badge><span className="text-sm text-slate-500">Clearance, classroom scope, service scope, conflicts, and revisions are server-enforced.</span></div>
    {error ? <div className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-700" role="alert">{error}</div> : null}
    {message ? <div className="rounded-2xl bg-emerald-50 p-4 text-sm font-medium text-emerald-700" role="status">{message}</div> : null}
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <Card className="overflow-hidden"><div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-lg font-extrabold">Volunteer directory</h2><p className="mt-1 text-sm text-slate-500">Staff membership and parent household relationships remain separate records.</p></div><label className="relative block sm:w-64"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" /><span className="sr-only">Search volunteers</span><input className="input pl-9" onChange={(event) => setSearch(event.target.value)} placeholder="Name, email, clearance" value={search} /></label></div><div className="divide-y divide-slate-100">{visibleVolunteers.map((volunteer) => <button className={`flex w-full items-center justify-between gap-3 p-5 text-left hover:bg-slate-50 ${selectedId === volunteer.id ? "bg-ocean-50" : ""}`} key={volunteer.id} onClick={() => selectVolunteer(volunteer)} type="button"><span className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ocean-50 text-ocean-700"><UserRound className="size-5" /></span><span className="min-w-0"><span className="block truncate font-bold">{volunteer.displayName}</span><span className="block truncate text-xs text-slate-500">{volunteer.email || "No email"} · {volunteer.assignedClassroomIds.length} classroom approvals</span></span></span><span className="flex items-center gap-2"><Badge tone={tone(volunteer.clearanceStatus)}>{volunteer.clearanceStatus}</Badge><Badge tone={tone(volunteer.status)}>{volunteer.status}</Badge></span></button>)}{visibleVolunteers.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No authorized volunteer profiles match this search.</p> : null}</div></Card>
      <Card className="p-5"><div className="flex items-center gap-3"><ShieldCheck className="size-5 text-ocean-700" /><div><h2 className="font-extrabold">Readiness</h2><p className="text-xs text-slate-500">Current view is permission-derived.</p></div></div><div className="mt-5 grid gap-3 sm:grid-cols-3 xl:grid-cols-1">{[["current", "Current clearance"], ["expiring", "Review expirations"], ["open", "Open substitutes"]].map(([key, label]) => <div className="rounded-xl bg-slate-50 p-3" key={key}><p className="text-xl font-extrabold">{key === "current" ? data?.volunteers.filter((item) => item.clearanceStatus === "current").length : key === "expiring" ? data?.volunteers.filter((item) => item.clearanceExpiresAt && new Date(item.clearanceExpiresAt).getTime() < Date.now() + 30 * 86400000).length : data?.substituteRequests.length}</p><p className="text-xs text-slate-500">{label}</p></div>)}</div></Card>
    </div>
    {selected && profile ? <Card className="p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-ocean-700">Volunteer profile</p><h2 className="mt-1 text-xl font-extrabold">{selected.displayName}</h2></div><Badge tone="info">Revision {selected.revision}</Badge></div><div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4"><label><span className="label">Display name</span><input className="input" disabled={!isAdmin} value={profile.displayName} onChange={(event) => setProfile({ ...profile, displayName: event.target.value })} /></label><label><span className="label">Email</span><input className="input" disabled={!isAdmin} value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })} /></label><label><span className="label">Phone</span><input className="input" value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} /></label><label><span className="label">Status</span><select className="input" disabled={!isAdmin} value={profile.status} onChange={(event) => setProfile({ ...profile, status: event.target.value as ProfileForm["status"] })}><option value="active">Active</option><option value="inactive">Inactive</option></select></label><label><span className="label">Clearance</span><select className="input" disabled={!isAdmin} value={profile.clearanceStatus} onChange={(event) => setProfile({ ...profile, clearanceStatus: event.target.value as ProfileForm["clearanceStatus"] })}><option value="pending">Pending</option><option value="current">Current</option><option value="expired">Expired</option><option value="revoked">Revoked</option></select></label><label><span className="label">Clearance expires</span><input className="input" disabled={!isAdmin} type="date" value={profile.clearanceExpiresAt} onChange={(event) => setProfile({ ...profile, clearanceExpiresAt: event.target.value })} /></label><label><span className="label">Qualifications</span><input className="input" disabled={!isAdmin} placeholder="Orientation, First aid, …" value={profile.qualifications} onChange={(event) => setProfile({ ...profile, qualifications: event.target.value })} /></label><label><span className="label">Training</span><input className="input" disabled={!isAdmin} placeholder="Safeguarding, CPR, …" value={profile.training} onChange={(event) => setProfile({ ...profile, training: event.target.value })} /></label><label><span className="label">Weekly availability</span><select className="input" value={profile.availabilityWeekday} onChange={(event) => setProfile({ ...profile, availabilityWeekday: Number(event.target.value) })}>{weekdays.map((day, index) => <option key={day} value={index + 1}>{day}</option>)}</select></label><label><span className="label">Unavailable dates</span><input className="input" placeholder="YYYY-MM-DD, …" value={profile.unavailableDates} onChange={(event) => setProfile({ ...profile, unavailableDates: event.target.value })} /></label></div><div className="mt-3 grid gap-3 sm:grid-cols-2"><label><span className="label">Available from</span><input className="input" type="time" value={profile.availabilityStart} onChange={(event) => setProfile({ ...profile, availabilityStart: event.target.value })} /></label><label><span className="label">Available until</span><input className="input" type="time" value={profile.availabilityEnd} onChange={(event) => setProfile({ ...profile, availabilityEnd: event.target.value })} /></label></div><div className="mt-4 flex flex-wrap gap-2"><span className="text-sm font-semibold">Classroom approvals:</span>{data?.classrooms.map((classroom) => <label className="flex items-center gap-2 text-sm" key={classroom.id}><input checked={profile.assignedClassroomIds.includes(classroom.id)} disabled={!isAdmin} type="checkbox" onChange={(event) => setProfile({ ...profile, assignedClassroomIds: event.target.checked ? [...profile.assignedClassroomIds, classroom.id] : profile.assignedClassroomIds.filter((id) => id !== classroom.id) })} />{classroom.name}</label>)}</div><Button className="mt-5" disabled={busy} onClick={() => void saveProfile()} variant="ocean">{busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Save profile and availability</Button></Card> : null}
    {isAdmin ? <Card className="p-5"><div className="flex items-center gap-3"><CalendarDays className="size-5 text-ocean-700" /><div><h2 className="font-extrabold">Schedule editor</h2><p className="text-sm text-slate-500">Drafts can be reviewed before publication; published assignments recheck eligibility and conflicts.</p></div></div><div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5"><label><span className="label">Volunteer</span><select className="input" value={assignmentForm.volunteerId} onChange={(event) => setAssignmentForm({ ...assignmentForm, volunteerId: event.target.value })}><option value="">Select volunteer</option>{data?.volunteers.map((volunteer) => <option key={volunteer.id} value={volunteer.id}>{volunteer.displayName}</option>)}</select></label><label><span className="label">Service</span><select className="input" value={assignmentForm.serviceInstanceId} onChange={(event) => setAssignmentForm({ ...assignmentForm, serviceInstanceId: event.target.value })}><option value="">Select service</option>{data?.services.map((service) => <option key={service.id} value={service.id}>{service.name} · {formatDate(service.startsAt)}</option>)}</select></label><label><span className="label">Classroom</span><select className="input" value={assignmentForm.classroomId} onChange={(event) => setAssignmentForm({ ...assignmentForm, classroomId: event.target.value })}><option value="">Select classroom</option>{data?.classrooms.map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}</select></label><label><span className="label">Assignment role</span><input className="input" value={assignmentForm.role} onChange={(event) => setAssignmentForm({ ...assignmentForm, role: event.target.value })} /></label><label><span className="label">Status</span><select className="input" value={assignmentForm.status} onChange={(event) => setAssignmentForm({ ...assignmentForm, status: event.target.value as "draft" | "published" })}><option value="draft">Draft</option><option value="published">Publish</option></select></label></div><Button className="mt-4" disabled={busy} onClick={() => void saveAssignment()} variant="ocean"><CalendarDays className="size-4" />Save assignment</Button><div className="mt-4 border-t border-slate-100 pt-4"><p className="font-bold">Recurring template</p><div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-6"><select aria-label="Template volunteer" className="input" value={templateForm.volunteerId} onChange={(event) => setTemplateForm({ ...templateForm, volunteerId: event.target.value })}><option value="">Volunteer</option>{data?.volunteers.map((volunteer) => <option key={volunteer.id} value={volunteer.id}>{volunteer.displayName}</option>)}</select><select aria-label="Template classroom" className="input" value={templateForm.classroomId} onChange={(event) => setTemplateForm({ ...templateForm, classroomId: event.target.value })}><option value="">Classroom</option>{data?.classrooms.map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}</select><select aria-label="Template weekday" className="input" value={templateForm.weekday} onChange={(event) => setTemplateForm({ ...templateForm, weekday: Number(event.target.value) })}>{weekdays.map((day, index) => <option key={day} value={index + 1}>{day}</option>)}</select><input aria-label="Template start time" className="input" type="time" value={templateForm.startTime} onChange={(event) => setTemplateForm({ ...templateForm, startTime: event.target.value })} /><input aria-label="Template end time" className="input" type="time" value={templateForm.endTime} onChange={(event) => setTemplateForm({ ...templateForm, endTime: event.target.value })} /><Button disabled={busy} onClick={() => void saveTemplate()} variant="secondary"><CalendarDays className="size-4" />Save recurring</Button></div></div></Card> : null}
    <Card className="overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5"><div className="flex items-center gap-3"><Clock3 className="size-5 text-ocean-700" /><div><h2 className="font-extrabold">Assignments and participation</h2><p className="text-sm text-slate-500">Weekly/monthly service dates are bounded by the returned schedule window.</p></div></div><div className="flex gap-2" aria-label="Schedule range"><Button onClick={() => setScheduleWindow("week")} size="sm" variant={scheduleWindow === "week" ? "ocean" : "secondary"}>Week</Button><Button onClick={() => setScheduleWindow("month")} size="sm" variant={scheduleWindow === "month" ? "ocean" : "secondary"}>Month</Button></div></div><div className="divide-y divide-slate-100">{visibleAssignments.map((assignment) => { const row = assignment as Record<string, unknown>; const volunteer = data?.volunteers.find((item) => item.id === assignmentValue(row, "volunteerId")); const own = assignmentValue(row, "volunteerId") === data?.viewer.userId; return <div className="grid gap-3 p-5 lg:grid-cols-[minmax(12rem,1fr)_minmax(10rem,.8fr)_8rem_8rem_auto] lg:items-center" key={String(row.id)}><div><p className="font-bold">{assignmentValue(row, "serviceName") || "Service"} · {formatDate(row.serviceStartsAt)}</p><p className="text-sm text-slate-500">{assignmentValue(row, "classroomName")} · {assignmentValue(row, "role")} · {volunteer?.displayName ?? "Volunteer"}</p></div><div className="flex gap-2"><Badge tone={tone(assignmentValue(row, "status"))}>{assignmentValue(row, "status")}</Badge><Badge tone={tone(assignmentValue(row, "attendanceStatus"))}>{assignmentValue(row, "attendanceStatus")}</Badge></div><span className="text-sm text-slate-500">rev {String(row.revision ?? 0)}</span><span className="text-sm text-slate-500">{assignmentValue(row, "status") === "published" ? "Awaiting response" : "Schedule record"}</span><div className="flex flex-wrap gap-2">{own && assignmentValue(row, "status") === "published" ? <><Button disabled={busy} onClick={() => void respond(row, "accept")} size="sm" variant="ocean"><Check className="size-4" />Accept</Button><Button disabled={busy} onClick={() => void respond(row, "reject")} size="sm" variant="secondary"><X className="size-4" />Decline</Button></> : null}{own && ["accepted", "published"].includes(assignmentValue(row, "status")) ? <Button disabled={busy} onClick={() => void requestSubstitute(row)} size="sm" variant="secondary"><UserRoundPlus className="size-4" />Request substitute</Button> : null}{isAdmin && ["accepted", "published"].includes(assignmentValue(row, "status")) ? <><Button disabled={busy} onClick={() => void recordAttendance(row, "attended")} size="sm" variant="secondary">Mark attended</Button><Button disabled={busy} onClick={() => void recordAttendance(row, "no_show")} size="sm" variant="ghost">No-show</Button></> : null}</div></div>; })}{visibleAssignments.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No assignments in this {scheduleWindow} view.</p> : null}</div></Card>
    {(data?.substituteRequests.length ?? 0) > 0 ? <Card className="p-5"><h2 className="font-extrabold">Open substitute requests</h2><div className="mt-3 space-y-3">{data?.substituteRequests.map((request) => <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4" key={request.id}><div><p className="font-semibold">Assignment {String(request.assignmentId ?? "unknown")}</p><p className="text-sm text-slate-500">{String(request.reason ?? "No reason supplied")}</p></div>{!isAdmin ? <Button disabled={busy} onClick={() => void acceptSubstitute(request)} size="sm" variant="ocean"><Check className="size-4" />Accept substitute</Button> : <Badge tone="warning">Open for eligible volunteers</Badge>}</div>)}</div></Card> : null}
  </div>;
}
