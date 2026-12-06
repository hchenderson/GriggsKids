"use client";

import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import { Building2, Check, Loader2, Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, getFirebaseServices } from "@/lib/firebase/client";
import { saveClassroomCommand } from "@/lib/firebase/commands";

type Form = {
  name: string;
  description: string;
  location: string;
  minimumAgeMonths: number | null;
  maximumAgeMonths: number | null;
  eligibleGrades: string;
  maximumCapacity: number;
  minimumStaffing: number;
  status: "active" | "disabled" | "archived";
  assignedTeacherIds: string;
  availableServiceIds: string;
  defaultRecommendation: boolean;
};

type ClassroomRow = Form & { id: string };

const emptyForm: Form = {
  name: "",
  description: "",
  location: "",
  minimumAgeMonths: null,
  maximumAgeMonths: null,
  eligibleGrades: "",
  maximumCapacity: 12,
  minimumStaffing: 1,
  status: "active",
  assignedTeacherIds: "",
  availableServiceIds: "",
  defaultRecommendation: false
};

export function ClassroomAdministration() {
  const organizationId = getConfiguredOrganizationId();
  const { auth, db } = getFirebaseServices();
  const [canManage, setCanManage] = useState(false);
  const [rooms, setRooms] = useState<ClassroomRow[]>([]);
  const [form, setForm] = useState<Form>(emptyForm);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    const stopRooms = onSnapshot(collection(db, "organizations", organizationId, "classrooms"), (snapshot) => {
      setRooms(snapshot.docs.map((item) => ({
        id: item.id,
        name: String(item.get("name") ?? item.id),
        description: String(item.get("description") ?? ""),
        location: String(item.get("location") ?? ""),
        minimumAgeMonths: item.get("minimumAgeMonths") == null ? null : Number(item.get("minimumAgeMonths")),
        maximumAgeMonths: item.get("maximumAgeMonths") == null ? null : Number(item.get("maximumAgeMonths")),
        eligibleGrades: Array.isArray(item.get("eligibleGrades")) ? (item.get("eligibleGrades") as string[]).join(", ") : "",
        maximumCapacity: Number(item.get("maximumCapacity") ?? 0),
        minimumStaffing: Number(item.get("minimumStaffing") ?? 0),
        status: item.get("status") === "disabled" || item.get("status") === "archived" ? item.get("status") : "active",
        assignedTeacherIds: Array.isArray(item.get("assignedTeacherIds")) ? (item.get("assignedTeacherIds") as string[]).join(", ") : "",
        availableServiceIds: Array.isArray(item.get("availableServiceIds")) ? (item.get("availableServiceIds") as string[]).join(", ") : "",
        defaultRecommendation: item.get("defaultRecommendation") === true
      })));
    }, () => setError("Classroom configuration could not be loaded."));
    let stopMember: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopMember?.();
      stopMember = undefined;
      if (!user) { setCanManage(false); return; }
      stopMember = onSnapshot(doc(db, "organizations", organizationId, "members", user.uid), (member) => {
        const roles = (member.get("roles") as string[] | undefined) ?? [];
        setCanManage(member.get("status") === "active" && (roles.includes("organization_owner") || roles.includes("ministry_admin")));
      }, () => setCanManage(false));
    });
    return () => { stopRooms(); stopAuth(); stopMember?.(); };
  }, [auth, db, organizationId]);

  function edit(roomId: string) {
    const room = rooms.find((item) => item.id === roomId);
    if (!room) return;
    setSelectedId(roomId);
    setForm({ ...room, eligibleGrades: room.eligibleGrades, assignedTeacherIds: room.assignedTeacherIds, availableServiceIds: room.availableServiceIds });
    setMessage(null);
    setError(null);
  }

  async function save() {
    if (!organizationId || form.name.trim().length < 2) { setError("Enter a classroom name."); return; }
    setBusy(true); setError(null); setMessage(null);
    try {
      const result = await saveClassroomCommand({
        organizationId,
        classroomId: selectedId,
        idempotencyKey: crypto.randomUUID(),
        classroom: {
          name: form.name.trim(),
          description: form.description.trim(),
          location: form.location.trim(),
          minimumAgeMonths: form.minimumAgeMonths,
          maximumAgeMonths: form.maximumAgeMonths,
          eligibleGrades: form.eligibleGrades.split(",").map((value) => value.trim()).filter(Boolean),
          maximumCapacity: Number(form.maximumCapacity),
          minimumStaffing: Number(form.minimumStaffing),
          status: form.status,
          assignedTeacherIds: form.assignedTeacherIds.split(",").map((value) => value.trim()).filter(Boolean),
          availableServiceIds: form.availableServiceIds.split(",").map((value) => value.trim()).filter(Boolean),
          defaultRecommendation: form.defaultRecommendation
        }
      });
      setSelectedId(result.classroomId);
      setMessage("Classroom configuration saved. Capacity and status are now authoritative for operations.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Classroom configuration could not be saved."); }
    finally { setBusy(false); }
  }

  if (!canManage) return null;
  return <Card className="mt-6 overflow-hidden"><div className="border-b border-slate-100 p-5 sm:p-6"><div className="flex items-center gap-2"><Building2 className="size-5 text-ocean-700" /><h2 className="text-xl font-extrabold">Classroom administration</h2></div><p className="mt-1 text-sm text-slate-500">Eligibility, capacity, staffing targets, service availability, and disabled-state changes are saved through an audited owner/admin command.</p></div><div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6"><label><span className="label">Classroom name</span><input className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label><label><span className="label">Status</span><select className="input" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as Form["status"] })}><option value="active">Active</option><option value="disabled">Disabled</option><option value="archived">Archived</option></select></label><label><span className="label">Location</span><input className="input" value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></label><label><span className="label">Capacity</span><input className="input" min="1" max="500" type="number" value={form.maximumCapacity} onChange={(event) => setForm({ ...form, maximumCapacity: Number(event.target.value) })} /></label><label><span className="label">Minimum age (months)</span><input className="input" min="0" type="number" value={form.minimumAgeMonths ?? ""} onChange={(event) => setForm({ ...form, minimumAgeMonths: event.target.value ? Number(event.target.value) : null })} /></label><label><span className="label">Maximum age (months)</span><input className="input" min="0" type="number" value={form.maximumAgeMonths ?? ""} onChange={(event) => setForm({ ...form, maximumAgeMonths: event.target.value ? Number(event.target.value) : null })} /></label><label><span className="label">Eligible grades</span><input className="input" placeholder="Preschool, K, 1" value={form.eligibleGrades} onChange={(event) => setForm({ ...form, eligibleGrades: event.target.value })} /></label><label><span className="label">Minimum staffing</span><input className="input" min="0" type="number" value={form.minimumStaffing} onChange={(event) => setForm({ ...form, minimumStaffing: Number(event.target.value) })} /></label><label className="sm:col-span-2"><span className="label">Assigned staff IDs (comma-separated)</span><input className="input" value={form.assignedTeacherIds} onChange={(event) => setForm({ ...form, assignedTeacherIds: event.target.value })} /></label><label className="sm:col-span-2"><span className="label">Available service IDs (comma-separated)</span><input className="input" value={form.availableServiceIds} onChange={(event) => setForm({ ...form, availableServiceIds: event.target.value })} /></label><label className="flex items-center gap-2 text-sm font-semibold"><input checked={form.defaultRecommendation} type="checkbox" onChange={(event) => setForm({ ...form, defaultRecommendation: event.target.checked })} /> Recommend this room by default</label></div><div className="flex flex-wrap items-center gap-3 border-t border-slate-100 p-5 sm:p-6"><Button onClick={() => { setSelectedId(undefined); setForm(emptyForm); setMessage(null); setError(null); }} variant="secondary"><Plus className="size-4" />New classroom</Button><Button disabled={busy} onClick={() => void save()} variant="ocean">{busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Save classroom</Button>{message ? <span className="text-sm font-semibold text-emerald-700" role="status">{message}</span> : null}{error ? <span className="text-sm font-semibold text-red-700" role="alert">{error}</span> : null}</div><div className="flex flex-wrap gap-2 border-t border-slate-100 p-5">{rooms.map((room) => <button className="rounded-xl border border-slate-200 px-3 py-2 text-left text-sm hover:border-ocean-400" key={room.id} onClick={() => edit(room.id)}><span className="block font-bold">{room.name}</span><Badge tone={room.status === "active" ? "success" : "neutral"}>{room.status} · {room.maximumCapacity}</Badge></button>)}</div></Card>;
}
