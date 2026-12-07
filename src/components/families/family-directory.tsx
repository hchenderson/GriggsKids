"use client";

import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, type DocumentData } from "firebase/firestore";
import { CheckCircle2, ChevronRight, Plus, Search, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, getFirebaseServices, isFirebaseConfigured } from "@/lib/firebase/client";
import { createTemporaryCaregiverCommand, saveChildProfileCommand, saveHouseholdCommand, updateChildAccessGrantCommand } from "@/lib/firebase/commands";

type Household = { id: string; displayName: string; status: string; primaryContact?: { name?: string; email?: string; phone?: string }; emergencyContacts?: Array<{ name: string; relationship: string; phone: string; email: string }>; communicationPreferences?: { email: boolean; sms: boolean; phone: boolean }; revision: number; childCount: number };
type ChildRow = { id: string; preferredName: string; access: Array<{ userId: string; relationship: string; status: string; pickupAllowed: boolean }> };

function parseHousehold(id: string, data: DocumentData): Household {
  return { id, displayName: String(data.displayName ?? "Unnamed household"), status: String(data.status ?? "active"), primaryContact: data.primaryContact, emergencyContacts: data.emergencyContacts ?? [], communicationPreferences: data.communicationPreferences ?? { email: true, sms: false, phone: true }, revision: Number(data.revision ?? 0), childCount: Number(data.childCount ?? 0) };
}

export function FamilyDirectory() {
  const organizationId = getConfiguredOrganizationId();
  const [households, setHouseholds] = useState<Household[]>([]);
  const [selected, setSelected] = useState<Household | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHouseholdForm, setShowHouseholdForm] = useState(false);
  const [showChildForm, setShowChildForm] = useState(false);
  const [householdName, setHouseholdName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [childName, setChildName] = useState("");
  const [childDob, setChildDob] = useState("");
  const [busy, setBusy] = useState(false);
  const [children, setChildren] = useState<ChildRow[]>([]);
  const [selectedChildId, setSelectedChildId] = useState("");
  const [guardianUserId, setGuardianUserId] = useState("");
  const [caregiverUserId, setCaregiverUserId] = useState("");

  useEffect(() => {
    if (!isFirebaseConfigured() || !organizationId) { setLoading(false); return; }
    const { auth, db } = getFirebaseServices();
    let stop: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stop?.();
      if (!user) { setError("Sign in as an authorized administrator to view family records."); setLoading(false); return; }
      stop = onSnapshot(query(collection(db, "organizations", organizationId, "households"), orderBy("displayName"), limit(50)), (snapshot) => {
        const rows = snapshot.docs.map((doc) => parseHousehold(doc.id, doc.data()));
        setHouseholds(rows); setLive(true); setLoading(false); setError(null);
      }, () => { setError("Family records are unavailable or this account is not authorized."); setLoading(false); });
    });
    return () => { stop?.(); stopAuth(); };
  }, [organizationId]);

  useEffect(() => {
    if (!organizationId || !selected) { setChildren([]); return; }
    let cancelled = false;
    void getDocs(query(collection(getFirebaseServices().db, "organizations", organizationId, "households", selected.id, "children"), limit(50))).then(async (snapshot) => {
      const rows = await Promise.all(snapshot.docs.map(async (link) => {
        const childSnapshot = await getDocs(query(collection(getFirebaseServices().db, "organizations", organizationId, "children", link.id, "access"), limit(50)));
        const child = await getDoc(doc(getFirebaseServices().db, "organizations", organizationId, "children", link.id));
        return { id: link.id, preferredName: String(child.data()?.preferredName ?? link.data().childId ?? link.id), access: childSnapshot.docs.map((grant) => ({ userId: String(grant.data().userId ?? grant.id), relationship: String(grant.data().relationship ?? "other"), status: String(grant.data().status ?? "revoked"), pickupAllowed: grant.data().pickupAllowed === true })) };
      }));
      if (!cancelled) setChildren(rows);
    }).catch(() => { if (!cancelled) setChildren([]); });
    return () => { cancelled = true; };
  }, [organizationId, selected]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return needle ? households.filter((household) => `${household.displayName} ${household.primaryContact?.name ?? ""} ${household.primaryContact?.email ?? ""}`.toLowerCase().includes(needle)) : households;
  }, [households, search]);

  async function createHousehold() {
    if (!organizationId || householdName.trim().length < 2 || contactName.trim().length < 2) return;
    setBusy(true); setError(null);
    try {
      const displayName = householdName.trim();
      const result = await saveHouseholdCommand({ organizationId, idempotencyKey: crypto.randomUUID(), household: { displayName: householdName.trim(), status: "active", primaryContact: { name: contactName.trim(), email: contactEmail.trim(), phone: "" }, emergencyContacts: [], communicationPreferences: { email: true, sms: false, phone: true } } });
      setHouseholdName(""); setContactName(""); setContactEmail(""); setShowHouseholdForm(false);
      setSelected({ id: result.householdId, displayName, status: "active", revision: result.revision, childCount: 0 });
    } catch { setError("Household was not saved. Refresh and verify your administrative permission."); } finally { setBusy(false); }
  }

  async function createChild() {
    if (!organizationId || !selected || childName.trim().length < 2 || !childDob) return;
    setBusy(true); setError(null);
    try {
      await saveChildProfileCommand({ organizationId, idempotencyKey: crypto.randomUUID(), child: { legalName: childName.trim(), preferredName: childName.trim(), dateOfBirth: childDob, grade: null, householdIds: [selected.id], activeClassroomId: null, defaultClassroomId: null, placementException: null, status: "active", photoConsent: "unknown", emergencyResponseInformation: "", allergies: [], medicalInformation: "", accommodationNeeds: "", communicationNeeds: "", emergencyContacts: [] } });
      setChildName(""); setChildDob(""); setShowChildForm(false); setError(null);
    } catch { setError("Child profile was not saved. Household and classroom eligibility are checked server-side."); } finally { setBusy(false); }
  }

  async function grantGuardian() {
    if (!organizationId || !selected || !selectedChildId || !guardianUserId.trim()) return;
    setBusy(true); setError(null);
    try {
      await updateChildAccessGrantCommand({ organizationId, childId: selectedChildId, householdId: selected.id, targetUserId: guardianUserId.trim(), idempotencyKey: crypto.randomUUID(), access: { status: "active", relationship: "parent", legalGuardian: true, recordViewAllowed: true, updateInfoAllowed: true, sensitiveInfoAllowed: false, checkInAllowed: true, pickupAllowed: true, consentAllowed: true, emergencyContactAllowed: true, effectiveAt: null, expiresAt: null } });
      setGuardianUserId("");
    } catch { setError("Guardian access was not changed. The target must be an active organization account and this child must belong to the selected household."); } finally { setBusy(false); }
  }

  async function grantCaregiver() {
    if (!organizationId || !selectedChildId || !caregiverUserId.trim()) return;
    setBusy(true); setError(null);
    try {
      await createTemporaryCaregiverCommand({ organizationId, idempotencyKey: crypto.randomUUID(), caregiverUserId: caregiverUserId.trim(), childIds: [selectedChildId], relationship: "Approved temporary caregiver", effectiveAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), serviceInstanceIds: [], pickupAllowed: true, checkInAllowed: false, emergencyContactAllowed: false });
      setCaregiverUserId("");
    } catch { setError("Temporary caregiver authorization was not created. Verify the active account and the selected child."); } finally { setBusy(false); }
  }

  async function toggleArchive() {
    if (!organizationId || !selected) return;
    setBusy(true); setError(null);
    try {
      await saveHouseholdCommand({ organizationId, householdId: selected.id, expectedRevision: selected.revision, idempotencyKey: crypto.randomUUID(), household: { displayName: selected.displayName, status: selected.status === "active" ? "archived" : "active", primaryContact: { name: selected.primaryContact?.name ?? "", email: selected.primaryContact?.email ?? "", phone: selected.primaryContact?.phone ?? "" }, emergencyContacts: selected.emergencyContacts ?? [], communicationPreferences: selected.communicationPreferences ?? { email: true, sms: false, phone: true } } });
    } catch { setError("The household status was not changed. Active child profiles or a newer revision may require review."); } finally { setBusy(false); }
  }

  if (loading) return <Card className="p-6 text-sm text-slate-600">Loading authorized family records…</Card>;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><Badge tone={live ? "success" : "warning"}>{live ? "Live authorized directory" : "Connected Firebase required"}</Badge><span className="text-sm text-slate-500">Showing up to 50 records per page</span></div><Button onClick={() => setShowHouseholdForm((value) => !value)} variant="ocean"><Plus className="size-4" /> New household</Button></div>
    {error ? <div className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-700" role="alert">{error}</div> : null}
    {showHouseholdForm ? <Card className="p-5"><h2 className="font-extrabold">Create household</h2><p className="mt-1 text-sm text-slate-500">Household membership does not itself grant guardian or pickup authority.</p><div className="mt-4 grid gap-3 md:grid-cols-3"><input aria-label="Household name" className="input" onChange={(event) => setHouseholdName(event.target.value)} placeholder="Household name" value={householdName} /><input aria-label="Primary contact name" className="input" onChange={(event) => setContactName(event.target.value)} placeholder="Primary contact name" value={contactName} /><input aria-label="Primary contact email" className="input" onChange={(event) => setContactEmail(event.target.value)} placeholder="Email (optional)" type="email" value={contactEmail} /></div><div className="mt-4 flex gap-2"><Button disabled={busy} onClick={() => void createHousehold()} variant="ocean">{busy ? "Saving…" : "Save household"}</Button><Button onClick={() => setShowHouseholdForm(false)} variant="ghost">Cancel</Button></div></Card> : null}
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(18rem,.7fr)]"><Card className="overflow-hidden"><div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-lg font-extrabold">Households</h2><p className="mt-1 text-sm text-slate-500">Search is limited to records the signed-in administrator may access.</p></div><label className="relative block sm:w-72"><span className="sr-only">Search households</span><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" /><input className="input pl-9" onChange={(event) => setSearch(event.target.value)} placeholder="Household, guardian, email" type="search" value={search} /></label></div><div className="divide-y divide-slate-100">{visible.map((household) => <button className={`flex w-full items-center justify-between gap-3 p-5 text-left hover:bg-slate-50 ${selected?.id === household.id ? "bg-ocean-50" : ""}`} key={household.id} onClick={() => setSelected(household)} type="button"><span className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ocean-50 text-ocean-700"><Users className="size-5" /></span><span className="min-w-0"><span className="block truncate font-bold">{household.displayName}</span><span className="block truncate text-xs text-slate-500">{household.primaryContact?.name || "No primary contact"} · {household.primaryContact?.email || "No email"}</span></span></span><span className="flex items-center gap-2"><Badge tone={household.status === "active" ? "success" : "neutral"}>{household.status}</Badge><ChevronRight className="size-4 text-slate-400" /></span></button>)}{visible.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No authorized households match this search.</p> : null}</div></Card><Card className="p-5">{selected ? <><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-ocean-700">Household detail</p><h2 className="mt-1 text-xl font-extrabold">{selected.displayName}</h2></div><div className="flex items-center gap-2"><Badge tone={selected.status === "active" ? "success" : "neutral"}>{selected.status}</Badge><Button disabled={busy} onClick={() => void toggleArchive()} size="sm" variant="ghost">{selected.status === "active" ? "Archive" : "Restore"}</Button></div></div><dl className="mt-5 space-y-3 text-sm"><div className="flex justify-between gap-3"><dt className="text-slate-500">Primary contact</dt><dd className="text-right font-semibold">{selected.primaryContact?.name || "Not supplied"}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Children</dt><dd className="font-semibold">{children.length}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Record revision</dt><dd className="font-semibold">{selected.revision}</dd></div></dl><div className="mt-5 space-y-2"><p className="text-sm font-bold">Children and explicit guardians</p>{children.map((child) => <button className={`w-full rounded-xl border p-3 text-left ${selectedChildId === child.id ? "border-ocean-500 bg-ocean-50" : "border-slate-200"}`} key={child.id} onClick={() => setSelectedChildId(child.id)} type="button"><span className="font-semibold">{child.preferredName}</span><span className="mt-1 block text-xs text-slate-500">{child.access.filter((grant) => grant.status === "active").map((grant) => `${grant.userId} · ${grant.relationship}${grant.pickupAllowed ? " · pickup" : ""}`).join("; ") || "No active relationship grants"}</span></button>)}{children.length === 0 ? <p className="text-sm text-slate-500">No child links on this household yet.</p> : null}</div><div className="mt-5 border-t border-slate-100 pt-4"><Button onClick={() => setShowChildForm((value) => !value)} variant="secondary"><Plus className="size-4" /> Add child profile</Button>{showChildForm ? <div className="mt-3 space-y-3"><input aria-label="Child name" className="input" onChange={(event) => setChildName(event.target.value)} placeholder="Child preferred/legal name" value={childName} /><label className="block text-sm font-semibold">Date of birth<input aria-label="Child date of birth" className="input mt-1" onChange={(event) => setChildDob(event.target.value)} type="date" value={childDob} /></label><Button disabled={busy} onClick={() => void createChild()} variant="ocean">{busy ? "Saving…" : "Create child profile"}</Button></div> : null}</div>{selectedChildId ? <div className="mt-5 space-y-3 border-t border-slate-100 pt-4"><p className="text-sm font-bold">Authorize an existing account</p><input aria-label="Guardian user ID" className="input" onChange={(event) => setGuardianUserId(event.target.value)} placeholder="Guardian account ID" value={guardianUserId} /><Button disabled={busy} onClick={() => void grantGuardian()} variant="secondary">Grant guardian permissions</Button><input aria-label="Caregiver user ID" className="input" onChange={(event) => setCaregiverUserId(event.target.value)} placeholder="Temporary caregiver account ID" value={caregiverUserId} /><Button disabled={busy} onClick={() => void grantCaregiver()} variant="secondary">Authorize caregiver for 24 hours</Button><p className="text-xs leading-5 text-slate-500">Account IDs are required; names, email addresses, or household resemblance never grant access. Caregiver authorization is time-limited and pickup-only.</p></div> : null}<p className="mt-4 flex gap-2 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900"><CheckCircle2 className="mt-0.5 size-4 shrink-0" /> Guardian permissions, medical access, pickup restrictions, and caregiver authorizations remain separate audited records.</p></> : <div className="py-12 text-center"><Users className="mx-auto size-8 text-slate-300" /><p className="mt-3 font-bold">Select a household</p><p className="mt-1 text-sm text-slate-500">Details and contextual actions appear here.</p></div>}</Card></div>
  </div>;
}
