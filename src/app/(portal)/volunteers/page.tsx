import { AlertTriangle, BadgeCheck, CalendarClock, Plus, Repeat2, UserCheck } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Volunteers" };

const assignments = [
  ["Nursery", "Demo Volunteer A", "Lead", "Confirmed"],
  ["Nursery", "Demo Volunteer B", "Assistant", "Confirmed"],
  ["Preschool", "Demo Volunteer C", "Teacher", "Confirmed"],
  ["Preschool", "Open position", "Assistant", "Unfilled"],
  ["Elementary", "Demo Volunteer D", "Small group", "Pending"]
] as const;

export default function VolunteersPage() {
  return (
    <>
      <PageHeader
        actions={
          <>
            <Button variant="secondary">
              <Repeat2 aria-hidden="true" className="size-4" /> Build rotation
            </Button>
            <Button variant="ocean">
              <Plus aria-hidden="true" className="size-4" /> Add assignment
            </Button>
          </>
        }
        description="Schedule only cleared volunteers, detect conflicts, and resolve vacancies transactionally."
        eyebrow="Serving"
        title="Volunteers"
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5 sm:p-6">
            <div>
              <h2 className="text-lg font-extrabold">Sunday morning schedule</h2>
              <p className="mt-1 text-sm text-slate-500">Published · November 30</p>
            </div>
            <Badge tone="warning">1 vacancy</Badge>
          </div>
          <div className="divide-y divide-slate-100">
            {assignments.map(([room, volunteer, role, status], index) => (
              <div className="grid gap-3 p-5 sm:grid-cols-[10rem_1fr_9rem_8rem] sm:items-center sm:px-6" key={`${room}-${index}`}>
                <span className="font-bold">{room}</span>
                <span className={volunteer === "Open position" ? "font-bold text-amber-700" : "text-slate-700"}>
                  {volunteer}
                </span>
                <span className="text-sm text-slate-500">{role}</span>
                <Badge tone={status === "Confirmed" ? "success" : status === "Pending" ? "info" : "warning"}>
                  {status}
                </Badge>
              </div>
            ))}
          </div>
        </Card>

        <aside className="space-y-5">
          <Card className="p-5">
            <h2 className="font-extrabold">Readiness</h2>
            <div className="mt-5 space-y-4">
              {[
                [BadgeCheck, "24 cleared", "Background checks current", "text-emerald-700 bg-emerald-50"],
                [CalendarClock, "3 expiring", "Within the next 30 days", "text-amber-700 bg-amber-50"],
                [UserCheck, "89% confirmed", "For this service", "text-ocean-700 bg-ocean-50"]
              ].map(([Icon, value, label, color]) => {
                const ItemIcon = Icon as typeof BadgeCheck;
                return (
                  <div className="flex items-center gap-3" key={value as string}>
                    <span className={`grid size-10 place-items-center rounded-xl ${color as string}`}>
                      <ItemIcon aria-hidden="true" className="size-4" />
                    </span>
                    <div>
                      <p className="font-extrabold">{value as string}</p>
                      <p className="text-xs text-slate-500">{label as string}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
          <Card className="border-amber-200 bg-amber-50 p-5 shadow-none">
            <AlertTriangle aria-hidden="true" className="mb-3 size-5 text-amber-700" />
            <h2 className="font-extrabold text-amber-900">Preschool vacancy</h2>
            <p className="mt-2 text-sm leading-6 text-amber-800">
              Only active volunteers with current clearance and preschool approval can accept.
            </p>
            <Button className="mt-4" size="sm" variant="secondary">
              Notify eligible volunteers
            </Button>
          </Card>
        </aside>
      </div>
    </>
  );
}
