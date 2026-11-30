import { Download, ShieldCheck, TrendingUp, UsersRound } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Reports" };

const weeks = [42, 55, 49, 68, 61, 72, 66, 78, 74, 82, 76, 88];

export default function ReportsPage() {
  return (
    <>
      <PageHeader
        actions={
          <Button variant="secondary">
            <Download aria-hidden="true" className="size-4" /> Export report
          </Button>
        }
        description="Attendance trends and operational signals with organization-scoped, audited exports."
        eyebrow="Insights"
        title="Reports"
      />
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        {[
          ["74", "Average weekly attendance", UsersRound, "text-ocean-700 bg-ocean-50"],
          ["+8%", "Quarter-over-quarter", TrendingUp, "text-emerald-700 bg-emerald-50"],
          ["100%", "Reconciled checkouts", ShieldCheck, "text-ink bg-slate-100"]
        ].map(([value, label, Icon, color]) => {
          const MetricIcon = Icon as typeof UsersRound;
          return (
            <Card className="flex items-center gap-4 p-5" key={label as string}>
              <span className={`grid size-11 place-items-center rounded-2xl ${color as string}`}><MetricIcon aria-hidden="true" className="size-5" /></span>
              <div><p className="text-2xl font-extrabold">{value as string}</p><p className="text-sm text-slate-500">{label as string}</p></div>
            </Card>
          );
        })}
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Card className="p-5 sm:p-6">
          <div className="mb-8">
            <h2 className="text-lg font-extrabold">12-week attendance</h2>
            <p className="mt-1 text-sm text-slate-500">Synthetic aggregate data · no child-level details</p>
          </div>
          <div className="flex h-64 items-end gap-2 border-b border-slate-200 px-1" role="img" aria-label="Attendance generally trends upward over twelve weeks">
            {weeks.map((value, index) => (
              <div className="group relative flex h-full flex-1 items-end" key={`${value}-${index}`}>
                <div className="w-full rounded-t-lg bg-ocean-500 transition hover:bg-ocean-600" style={{ height: `${value}%` }}>
                  <span className="sr-only">Week {index + 1}: {value} percent of chart scale</span>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex justify-between text-xs font-medium text-slate-400"><span>12 weeks ago</span><span>This week</span></div>
        </Card>
        <Card className="p-5">
          <h2 className="font-extrabold">Data handling</h2>
          <ul className="mt-4 space-y-4 text-sm leading-6 text-slate-600">
            <li className="flex gap-2"><ShieldCheck aria-hidden="true" className="mt-1 size-4 shrink-0 text-ocean-600" />Exports require an authorized owner or administrator.</li>
            <li className="flex gap-2"><ShieldCheck aria-hidden="true" className="mt-1 size-4 shrink-0 text-ocean-600" />Every export is recorded in the organization audit log.</li>
            <li className="flex gap-2"><ShieldCheck aria-hidden="true" className="mt-1 size-4 shrink-0 text-ocean-600" />Retention settings are applied per organization.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
