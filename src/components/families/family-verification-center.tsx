"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, isFirebaseConfigured } from "@/lib/firebase/client";
import { completeFamilyVerificationCommand, getFamilyVerificationContextCommand, saveFamilyVerificationPolicyCommand, type FamilyVerificationContext } from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

const sections = [
  ["contact", "Contact information"],
  ["emergency_contacts", "Emergency contacts"],
  ["child_information", "Child information"],
  ["medical_and_allergies", "Medical and allergy information"],
  ["existing_consents", "Existing consents"]
] as const;

export function FamilyVerificationCenter() {
  const organizationId = getConfiguredOrganizationId();
  const [context, setContext] = useState<FamilyVerificationContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [householdId, setHouseholdId] = useState("");
  const [childIds, setChildIds] = useState<string[]>([]);
  const [reviewedSections, setReviewedSections] = useState<string[]>(sections.map(([id]) => id));
  const [intervalDays, setIntervalDays] = useState("365");
  const [reminderLeadDays, setReminderLeadDays] = useState("30");
  const pendingCommands = useRef(new Map<string, string>());

  const refresh = useCallback(async () => {
    if (!organizationId || !isFirebaseConfigured()) { setLoading(false); return; }
    try {
      const next = await getFamilyVerificationContextCommand({ organizationId });
      setContext(next); setIntervalDays(String(next.policy.verificationIntervalDays)); setReminderLeadDays(String(next.policy.reminderLeadDays));
      setHouseholdId((current) => current || next.targets.find((target) => target.kind === "household")?.id || "");
      setChildIds((current) => current.length > 0 ? current : next.targets.filter((target) => target.kind === "child").map((target) => target.id));
      setError(null);
    } catch { setError("Family verification is unavailable or this account is not authorized."); }
    finally { setLoading(false); }
  }, [organizationId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const households = useMemo(() => context?.targets.filter((target) => target.kind === "household") ?? [], [context]);
  const children = useMemo(() => context?.targets.filter((target) => target.kind === "child") ?? [], [context]);
  const selectedHousehold = households.find((target) => target.id === householdId);
  const dueCount = context?.targets.filter((target) => target.status === "due").length ?? 0;

  async function savePolicy() {
    if (!organizationId) return;
    setBusy(true); setError(null); setMessage(null);
    const signature = "family-verification-policy";
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID(); pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({ organizationId, command: "save_family_verification_policy", idempotencyKey, execute: (key) => saveFamilyVerificationPolicyCommand({ organizationId, verificationIntervalDays: Number(intervalDays), reminderLeadDays: Number(reminderLeadDays), enabled: true, expectedRevision: context?.policy.revision, idempotencyKey: key }) });
      if (outcome.status === "unknown") { setError("Policy save outcome is unknown. Refresh before retrying."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature); setMessage("Family verification policy saved with a revisioned audit record."); await refresh();
    } catch { setError("The policy was not saved. Check the interval and administrative permission."); } finally { setBusy(false); }
  }

  async function complete() {
    if (!organizationId || !householdId || childIds.length === 0 || reviewedSections.length !== sections.length) { setError("Select the authorized household, children, and every review section before completing verification."); return; }
    setBusy(true); setError(null); setMessage(null);
    const signature = `family-verification:${householdId}:${childIds.slice().sort().join(",")}`;
    const idempotencyKey = pendingCommands.current.get(signature) ?? crypto.randomUUID(); pendingCommands.current.set(signature, idempotencyKey);
    try {
      const outcome = await executeWithOutcomeRecovery({ organizationId, command: "complete_family_verification", idempotencyKey, execute: (key) => completeFamilyVerificationCommand({ organizationId, householdId, childIds, reviewedSections: reviewedSections as Array<typeof sections[number][0]>, childChanges: [], idempotencyKey: key }) });
      if (outcome.status === "unknown") { setError("Verification outcome is unknown. Refresh the verification history before retrying."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      pendingCommands.current.delete(signature); setMessage("Family information review completed. Any requested changes remain subject to administrative review."); await refresh();
    } catch { setError("Verification was not recorded. The account may no longer have legal-guardian authority for every selected child."); } finally { setBusy(false); }
  }

  if (!isFirebaseConfigured() || !organizationId) return <Card className="p-5 text-sm text-slate-600">Connect the isolated local emulator or staging Firebase environment to use family verification.</Card>;
  if (loading) return <Card className="p-5 text-sm text-slate-600">Loading family verification…</Card>;
  if (!context) return <Card className="p-5 text-sm text-slate-600">Family verification is unavailable.</Card>;
  return <div className="space-y-4">
    {error ? <p className="rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-800" role="alert">{error}</p> : null}
    {message ? <p className="rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800" role="status">{message}</p> : null}
    <Card className="p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-ocean-700">Annual review</p><h2 className="mt-1 text-xl font-extrabold">Family information verification</h2><p className="mt-1 text-sm text-slate-600">Confirm the records you are authorized to review. Consequential changes create a separate administrative request.</p></div><Badge tone={dueCount > 0 ? "warning" : "success"}>{dueCount > 0 ? `${dueCount} review items due` : "Current"}</Badge></div>
      {context.viewer.administrator ? <div className="mt-5 grid gap-3 md:grid-cols-[1fr_1fr_auto]"><label><span className="label">Verification interval (days)</span><input className="input" min="30" max="730" onChange={(event) => setIntervalDays(event.target.value)} type="number" value={intervalDays} /></label><label><span className="label">Reminder lead (days)</span><input className="input" min="1" max="90" onChange={(event) => setReminderLeadDays(event.target.value)} type="number" value={reminderLeadDays} /></label><Button className="self-end" disabled={busy} onClick={() => void savePolicy()} variant="secondary">Save policy</Button></div> : null}
      {!context.viewer.administrator ? <div className="mt-5 space-y-4"><label><span className="label">Household to verify</span><select className="input" onChange={(event) => setHouseholdId(event.target.value)} value={householdId}><option value="">Select household</option>{households.map((target) => <option key={target.id} value={target.id}>{target.label} · {target.status}</option>)}</select></label><div><p className="label">Children to include</p><div className="mt-2 grid gap-2 sm:grid-cols-2">{children.map((target) => <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm" key={target.id}><input checked={childIds.includes(target.id)} onChange={(event) => setChildIds((current) => event.target.checked ? [...new Set([...current, target.id])] : current.filter((id) => id !== target.id))} type="checkbox" />{target.label} · {target.status}</label>)}</div></div><fieldset><legend className="label">Reviewed sections</legend><div className="mt-2 grid gap-2 sm:grid-cols-2">{sections.map(([id, label]) => <label className="flex items-center gap-2 text-sm" key={id}><input checked={reviewedSections.includes(id)} onChange={(event) => setReviewedSections((current) => event.target.checked ? [...new Set([...current, id])] : current.filter((item) => item !== id))} type="checkbox" />{label}</label>)}</div></fieldset><Button disabled={busy || !selectedHousehold} onClick={() => void complete()} variant="ocean">Complete authorized review</Button></div> : <div className="mt-5 space-y-3"><p className="text-sm text-slate-600">Policy revision {context.policy.revision}. Completion history is retained for administrative review; this panel does not expose medical or consent answers.</p>{context.recent.length > 0 ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Reviewer</th><th className="px-3 py-2">Household</th><th className="px-3 py-2">Children</th><th className="px-3 py-2">Verified</th></tr></thead><tbody>{context.recent.map((item) => <tr className="border-b border-slate-100" key={item.id}><td className="px-3 py-2">{item.reviewerUserId}</td><td className="px-3 py-2">{item.householdId}</td><td className="px-3 py-2">{item.childIds.length}</td><td className="px-3 py-2">{item.verifiedAt ? new Date(item.verifiedAt).toLocaleDateString() : "Pending"}</td></tr>)}</tbody></table></div> : <p className="text-sm text-slate-500">No completed verification records yet.</p>}</div>}
    </Card>
  </div>;
}
