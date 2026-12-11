"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, getFirebaseServices, isFirebaseConfigured } from "@/lib/firebase/client";
import { getFamilyContextCommand, submitFamilyChangeRequestCommand, type FamilyContext } from "@/lib/firebase/commands";
import { FamilyVerificationCenter } from "@/components/families/family-verification-center";

export function ParentFamilyCenter() {
  const organizationId = getConfiguredOrganizationId();
  const [context, setContext] = useState<FamilyContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requestChildId, setRequestChildId] = useState<string | null>(null);
  const [requestText, setRequestText] = useState("");
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => {
    if (!isFirebaseConfigured() || !organizationId) { setLoading(false); return; }
    const { auth, db } = getFirebaseServices();
    let generation = 0;
    let stopMembership: (() => void) | undefined;
    const clear = () => { generation += 1; setContext(null); setRequestText(""); setRequestChildId(null); setSubmitted(false); };
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopMembership?.(); clear(); setError(null);
      if (!user) { setError("Sign in to view your authorized family records."); setLoading(false); return; }
      stopMembership = onSnapshot(doc(db, "organizations", organizationId, "members", user.uid), (member) => {
        clear();
        if (member.get("status") !== "active") { setError("Your organization access is unavailable."); setLoading(false); return; }
        const current = generation;
        setLoading(true);
        void getFamilyContextCommand({ organizationId }).then((next) => { if (current === generation) { setContext(next); setError(null); } }).catch(() => { if (current === generation) setError("Your family records are unavailable or still awaiting approval."); }).finally(() => { if (current === generation) setLoading(false); });
      }, () => { clear(); setError("Your organization access is unavailable."); setLoading(false); });
    });
    return () => { generation += 1; stopAuth(); stopMembership?.(); };
  }, [organizationId]);
  async function submitRequest() {
    if (!organizationId || !requestChildId || requestText.trim().length < 3) return;
    try { await submitFamilyChangeRequestCommand({ organizationId, idempotencyKey: crypto.randomUUID(), childId: requestChildId, kind: "child_profile", reason: "Parent requested a family record update", proposedChanges: { requestedChange: requestText.trim() } }); setSubmitted(true); setRequestText(""); } catch { setError("The change request was not submitted. This information requires an authorized review."); }
  }
  if (loading) return <Card className="p-6 text-sm text-slate-600">Loading your authorized family records…</Card>;
  if (error) return <Card className="border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">{error}</Card>;
  return <div className="space-y-4"><div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-extrabold">My family</h2><p className="mt-1 text-sm text-slate-500">Only explicitly authorized children and household information are shown.</p></div><Badge tone="success">Live authorized view</Badge></div>{context?.changeRequests.length ? <Card className="p-5"><h2 className="font-extrabold">Submitted changes</h2><div className="mt-3 space-y-2">{context.changeRequests.map((request) => <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm" key={request.id}><span>{request.kind.replaceAll("_", " ")}</span><Badge tone={request.status === "approved" ? "success" : request.status === "rejected" ? "danger" : "warning"}>{request.status.replaceAll("_", " ")}</Badge></div>)}</div></Card> : null}{context?.households.map((household) => <Card className="p-5" key={household.id}><p className="text-xs font-bold uppercase tracking-[.16em] text-ocean-700">Household</p><h3 className="mt-1 text-lg font-extrabold">{household.displayName}</h3><p className="mt-2 text-sm text-slate-600">Primary contact: {household.primaryContact?.name || "Not supplied"}</p></Card>)}<div className="grid gap-4 md:grid-cols-2">{context?.children.map((child) => <Card className="p-5" key={child.id}><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-ocean-700">Authorized child</p><h3 className="mt-1 text-lg font-extrabold">{child.preferredName}</h3><p className="mt-1 text-sm text-slate-500">{child.grade || "Grade not recorded"} · {child.access.relationship.replaceAll("_", " ")}</p></div><Badge tone={child.access.pickupAllowed ? "success" : "neutral"}>{child.access.pickupAllowed ? "Pickup authorized" : "Pickup not authorized"}</Badge></div>{child.privateRecords.medical ? <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">Permitted medical information is available to this account.</p> : <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-500">Sensitive information is restricted to authorized personnel.</p>}{child.access.relationship === "parent" || child.access.relationship === "legal_guardian" ? <button className="mt-4 text-sm font-bold text-ocean-700 underline" onClick={() => setRequestChildId(requestChildId === child.id ? null : child.id)} type="button">Request an information change</button> : null}{requestChildId === child.id ? <div className="mt-3 space-y-2"><textarea aria-label={`Change request for ${child.preferredName}`} className="input min-h-24" onChange={(event) => setRequestText(event.target.value)} placeholder="Describe the change for ministry review" value={requestText} /><button className="rounded-xl bg-ocean-700 px-4 py-2 text-sm font-bold text-white" onClick={() => void submitRequest()} type="button">Submit for review</button></div> : null}</Card>)}</div>{submitted ? <Card className="border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">Your change request was submitted for administrative review.</Card> : null}{context && context.children.length === 0 ? <Card className="p-8 text-center text-sm text-slate-600">No approved child relationships are available to this account.</Card> : null}<FamilyVerificationCenter /></div>;
}
