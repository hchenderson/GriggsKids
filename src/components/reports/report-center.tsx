"use client";

import { Download, FileBarChart, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getConfiguredOrganizationId, isFirebaseConfigured } from "@/lib/firebase/client";
import { exportReportCommand, getReportingContextCommand, type ReportingContext, type ReportExportResult } from "@/lib/firebase/commands";
import { executeWithOutcomeRecovery } from "@/lib/firebase/outcome-recovery";

function dateOffset(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function percent(value: number | null): string {
  return value === null ? "—" : `${value}%`;
}

export function ReportCenter() {
  const organizationId = getConfiguredOrganizationId();
  const [fromDate, setFromDate] = useState(() => dateOffset(-90));
  const [toDate, setToDate] = useState(() => dateOffset(0));
  const [context, setContext] = useState<ReportingContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!organizationId || !isFirebaseConfigured()) { setLoading(false); return; }
    setLoading(true);
    try {
      setContext(await getReportingContextCommand({ organizationId, fromDate, toDate }));
      setError(null);
    } catch {
      setError("Reports are unavailable or this account is not authorized to view organization reports.");
    } finally { setLoading(false); }
  }, [fromDate, organizationId, toDate]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function exportReport(format: "csv" | "pdf") {
    if (!organizationId) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const outcome = await executeWithOutcomeRecovery<ReportExportResult>({
        organizationId,
        command: "export_report",
        idempotencyKey: crypto.randomUUID(),
        execute: (idempotencyKey) => exportReportCommand({ organizationId, fromDate, toDate, format, idempotencyKey })
      });
      if (outcome.status === "unknown") { setError("The export outcome is unknown. Review the export history before retrying with the same operation identifier."); return; }
      if (outcome.status === "rejected") throw outcome.error;
      const report = outcome.value;
      const content = format === "pdf" ? Uint8Array.from(atob(report.content), (character) => character.charCodeAt(0)) : report.content;
      const blob = new Blob([content], { type: report.contentType });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = report.fileName; anchor.click();
      URL.revokeObjectURL(url);
      setMessage(`The bounded aggregate ${format.toUpperCase()} was generated and recorded in the organization audit history.`);
    } catch { setError("The report export was not generated. Confirm administrator export permission and try again."); }
    finally { setBusy(false); }
  }

  if (!isFirebaseConfigured() || !organizationId) return <Card className="p-6 text-sm text-slate-600">Connect the isolated local emulator or staging Firebase environment to use reporting.</Card>;
  if (loading && !context) return <Card className="p-6 text-sm text-slate-600">Loading bounded organization report…</Card>;
  return <div className="space-y-5">
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3"><FileBarChart className="mt-1 size-5 text-ocean-700" /><div><h2 className="font-extrabold">{context?.branding.displayName ?? "Organization"} reporting</h2><p className="mt-1 text-sm text-slate-500">Aggregates are calculated from authoritative attendance, volunteer, form, and community records. Child-level records are not included in exports.</p></div></div>
        <div className="flex flex-wrap gap-2"><Button disabled={busy || !context} onClick={() => void exportReport("csv")} variant="secondary"><Download aria-hidden="true" className="size-4" />Export CSV</Button><Button disabled={busy || !context} onClick={() => void exportReport("pdf")} variant="secondary"><Download aria-hidden="true" className="size-4" />Export PDF</Button></div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-3"><label><span className="label">From</span><input className="input" onChange={(event) => setFromDate(event.target.value)} type="date" value={fromDate} /></label><label><span className="label">To</span><input className="input" onChange={(event) => setToDate(event.target.value)} type="date" value={toDate} /></label><div className="flex items-end"><Button className="w-full" disabled={loading || fromDate > toDate} onClick={() => void refresh()} variant="ocean">Refresh report</Button></div></div>
    </Card>
    {error ? <div className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-700" role="alert">{error}</div> : null}
    {message ? <div className="rounded-2xl bg-emerald-50 p-4 text-sm font-medium text-emerald-700" role="status">{message}</div> : null}
    {context ? <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[
        [context.attendance.physicalAttendance, "Physical attendance records"],
        [context.attendance.completedReleases, "Completed releases"],
        [context.volunteers.attended, "Volunteer attendances"],
        [context.engagement.formResponses, "Submitted form responses"]
      ].map(([value, label]) => <Card className="p-5" key={String(label)}><p className="text-2xl font-extrabold">{value}</p><p className="mt-1 text-sm text-slate-500">{label}</p></Card>)}</div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Card className="p-5 sm:p-6"><div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="font-extrabold">Service reconciliation</h2><p className="text-sm text-slate-500">{context.period.fromDate} through {context.period.toDate} · {context.period.timeZone}</p></div><Badge tone={context.attendance.unresolvedCorrections || context.attendance.unresolvedHeadcounts ? "warning" : "success"}>{context.attendance.unresolvedCorrections || context.attendance.unresolvedHeadcounts ? "Review required" : "Reconciled"}</Badge></div><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-3 pr-3">Service</th><th className="py-3 pr-3">Date</th><th className="py-3 pr-3">Physical</th><th className="py-3 pr-3">Released</th><th className="py-3 pr-3">Pickup</th><th className="py-3">Open review</th></tr></thead><tbody>{context.attendance.services.map((service) => <tr className="border-b border-slate-100" key={service.id}><td className="py-3 pr-3 font-semibold">{service.name}</td><td className="py-3 pr-3">{service.date ? new Date(service.date).toLocaleDateString() : "—"}</td><td className="py-3 pr-3">{service.physicallyPresent + service.checkedOut}</td><td className="py-3 pr-3">{service.checkedOut}</td><td className="py-3 pr-3">{service.pickupRequested}</td><td className="py-3">{service.unresolvedCorrections + service.unresolvedHeadcounts}</td></tr>)}</tbody></table></div>{context.attendance.services.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No service records fall within this period.</p> : null}</Card>
        <Card className="p-5"><div className="flex items-center gap-2"><ShieldCheck className="size-4 text-ocean-700" /><h2 className="font-extrabold">Operational signals</h2></div><dl className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-3"><dt className="text-slate-500">Pre-check-ins</dt><dd className="font-bold">{context.attendance.preCheckedIn}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Pickup requests</dt><dd className="font-bold">{context.attendance.pickupRequests}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Open corrections</dt><dd className="font-bold">{context.attendance.unresolvedCorrections}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Open headcounts</dt><dd className="font-bold">{context.attendance.unresolvedHeadcounts}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Volunteer fulfillment</dt><dd className="font-bold">{percent(context.volunteers.fulfillmentRate)}</dd></div></dl><p className="mt-5 text-xs leading-5 text-slate-500">Reports are bounded to protect cost and privacy. Export actions are administrator-only and audited.</p></Card>
      </div>
      <Card className="p-5"><h2 className="font-extrabold">Engagement and participation</h2><div className="mt-4 grid gap-3 sm:grid-cols-3 xl:grid-cols-7">{[[context.volunteers.assignments, "Assignments"], [context.volunteers.noShows, "Volunteer no-shows"], [context.engagement.publishedForms, "Published forms"], [context.engagement.approvedPosts, "Approved posts"], [context.engagement.visibleComments + context.engagement.reactions, "Comments + reactions"], [context.communications.simulatedDelivered, "Simulated delivered"], [context.communications.failedOrUncertain, "Failed or uncertain"]].map(([value, label]) => <div className="rounded-xl bg-slate-50 p-3" key={String(label)}><p className="font-extrabold">{value}</p><p className="mt-1 text-xs text-slate-500">{label}</p></div>)}</div><p className="mt-4 text-xs text-slate-500">Delivery counts are aggregate simulator evidence only; provider acceptance and physical FCM receipt remain separate.</p></Card>
      <Card className="p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-extrabold">Family and historical planning signals</h2><p className="mt-1 text-xs text-slate-500">Historical reports use explicit no-show and incident follow-up records; cancelled services and missing records are not inferred as absences.</p></div><Badge tone={context.aggregation.status === "fresh" ? "success" : "warning"}>{context.aggregation.status === "fresh" ? "Scheduled snapshot fresh" : context.aggregation.status === "stale" ? "Scheduled snapshot stale" : "On-demand only"}</Badge></div><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">{[[context.families.activeChildren, "Active children"], [context.families.firstTimeFamilies, "First-time families"], [context.families.returningFamilies, "Returning families"], [context.historical.recordedAbsences, "Recorded absences"], [context.historical.childrenAtAbsenceThreshold, "At threshold"], [context.historical.classroomAssignments, "Room assignments"]].map(([value, label]) => <div className="rounded-xl bg-slate-50 p-3" key={String(label)}><p className="font-extrabold">{value}</p><p className="mt-1 text-xs text-slate-500">{label}</p></div>)}</div><div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-5"><div><span className="text-slate-500">Follow-up records</span><strong className="ml-2">{context.outreach.followUpRequired}</strong></div><div><span className="text-slate-500">Follow-up resolved</span><strong className="ml-2">{context.outreach.followUpResolved}</strong></div><div><span className="text-slate-500">Notifications complete</span><strong className="ml-2">{context.outreach.parentNotificationsCompleted}</strong></div><div><span className="text-slate-500">Notifications pending</span><strong className="ml-2">{context.outreach.parentNotificationsPending}</strong></div><div><span className="text-slate-500">Absence threshold</span><strong className="ml-2">{context.historical.absenceThresholdServices} services</strong></div></div><div className="mt-4 grid gap-3 text-sm sm:grid-cols-3"><div><span className="text-slate-500">Consent expiring</span><strong className="ml-2">{context.engagement.consentExpiring}</strong></div><div><span className="text-slate-500">Verifications complete</span><strong className="ml-2">{context.engagement.familyVerificationsCompleted}</strong></div><div><span className="text-slate-500">Verifications due</span><strong className="ml-2">{context.engagement.familyVerificationsDue}</strong></div></div><p className="mt-4 text-xs text-slate-500">First-time families are households whose earliest bounded attendance falls in the selected period; returning families attended before the period. The bounded history window is limited by the report projection size.</p></Card>
    </> : null}
  </div>;
}
