import { AlertTriangle, CheckCircle2, FileCheck2, Search, UserRoundPlus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Families" };

const households = [
  { id: "01", guardians: 2, children: 2, verification: "Verified", consent: "Current" },
  { id: "02", guardians: 1, children: 1, verification: "Review due", consent: "Current" },
  { id: "03", guardians: 3, children: 3, verification: "Verified", consent: "1 form due" },
  { id: "04", guardians: 2, children: 1, verification: "Verified", consent: "Current" }
];

export default function FamiliesPage() {
  return (
    <>
      <PageHeader
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="secondary">
              <Link href="/families/registrations"><FileCheck2 aria-hidden="true" className="size-4" /> Review registrations</Link>
            </Button>
            <Button variant="ocean">
              <UserRoundPlus aria-hidden="true" className="size-4" /> Register guest
            </Button>
          </div>
        }
        description="Manage households, guardianship, record access, and pickup authorization as separate permissions."
        eyebrow="People"
        title="Families"
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        {[
          ["128", "Active households", Users, "bg-ocean-50 text-ocean-700"],
          ["3", "Registrations to review", FileCheck2, "bg-amber-50 text-amber-700"],
          ["11", "Annual verifications due", AlertTriangle, "bg-coral-50 text-coral-600"]
        ].map(([value, label, Icon, color]) => {
          const MetricIcon = Icon as typeof Users;
          return (
            <Card className="flex items-center gap-4 p-5" key={label as string}>
              <span className={`grid size-11 place-items-center rounded-2xl ${color as string}`}>
                <MetricIcon aria-hidden="true" className="size-5" />
              </span>
              <div>
                <p className="text-2xl font-extrabold tracking-tight">{value as string}</p>
                <p className="text-sm text-slate-500">{label as string}</p>
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="text-lg font-extrabold">Households</h2>
            <p className="mt-1 text-sm text-slate-500">Synthetic records · custody details are never shown in list views</p>
          </div>
          <label className="relative block sm:w-72">
            <span className="sr-only">Search households</span>
            <Search aria-hidden="true" className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm outline-none focus:border-ocean-500 focus:ring-4 focus:ring-ocean-100"
              placeholder="Search permitted records"
              type="search"
            />
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left">
            <thead className="bg-slate-50 text-sm text-slate-500">
              <tr>
                {[
                  "Household",
                  "Guardians",
                  "Children",
                  "Annual verification",
                  "Consent",
                  ""
                ].map((heading) => (
                  <th className="px-6 py-3 font-semibold" key={heading} scope="col">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {households.map((household) => (
                <tr className="hover:bg-slate-50" key={household.id}>
                  <th className="px-6 py-4 font-bold" scope="row">
                    Demo Household {household.id}
                  </th>
                  <td className="px-6 py-4 text-slate-600">{household.guardians}</td>
                  <td className="px-6 py-4 text-slate-600">{household.children}</td>
                  <td className="px-6 py-4">
                    <Badge tone={household.verification === "Verified" ? "success" : "warning"}>
                      {household.verification === "Verified" ? (
                        <CheckCircle2 aria-hidden="true" className="mr-1 size-3" />
                      ) : null}
                      {household.verification}
                    </Badge>
                  </td>
                  <td className="px-6 py-4">
                    <Badge tone={household.consent === "Current" ? "neutral" : "warning"}>{household.consent}</Badge>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Button size="sm" variant="ghost">
                      Review
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
