"use client";

import {
  Check,
  CircleHelp,
  Laptop,
  Printer,
  QrCode,
  ScanLine,
  Search,
  Smartphone,
  UserRoundPlus
} from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const methods = [
  {
    id: "mobile",
    icon: Smartphone,
    title: "On-site mobile",
    detail: "Scan today’s short-lived QR code. Physical handoff still requires staff confirmation.",
    action: "Show arrival QR"
  },
  {
    id: "kiosk",
    icon: Laptop,
    title: "Self-service kiosk",
    detail: "Start a privacy-resetting session on a registered device.",
    action: "Open kiosk session"
  },
  {
    id: "staff",
    icon: UserRoundPlus,
    title: "Staff-assisted",
    detail: "Resolve exceptions, register a guest, or reprint labels with an audit note.",
    action: "Assist a family"
  }
];

const initialQueue = [
  { id: "demo-a", family: "Demo Household 01", children: 2, time: "9:48 AM", status: "awaiting" },
  { id: "demo-b", family: "Demo Household 02", children: 1, time: "9:51 AM", status: "awaiting" },
  { id: "demo-c", family: "Demo Household 03", children: 3, time: "9:53 AM", status: "labels" }
] as const;

export function CheckInConsole() {
  const [selectedMethod, setSelectedMethod] = useState("mobile");
  const [query, setQuery] = useState("");
  const [completed, setCompleted] = useState<string[]>([]);

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="space-y-5">
        <Card className="p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold">Check-in method</h2>
              <p className="mt-1 text-sm text-slate-500">Sunday morning · arrival window closes at 10:20 AM</p>
            </div>
            <Badge tone="success">On-site check-in open</Badge>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {methods.map((method) => {
              const Icon = method.icon;
              const selected = selectedMethod === method.id;
              return (
                <button
                  aria-pressed={selected}
                  className={cn(
                    "min-h-52 rounded-2xl border p-5 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ocean-100",
                    selected
                      ? "border-ocean-500 bg-ocean-50"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  )}
                  key={method.id}
                  onClick={() => setSelectedMethod(method.id)}
                  type="button"
                >
                  <span
                    className={cn(
                      "mb-5 grid size-11 place-items-center rounded-xl",
                      selected ? "bg-ocean-600 text-white" : "bg-slate-100 text-slate-600"
                    )}
                  >
                    <Icon aria-hidden="true" className="size-5" />
                  </span>
                  <span className="block font-extrabold">{method.title}</span>
                  <span className="mt-2 block text-sm leading-6 text-slate-600">{method.detail}</span>
                  <span className="mt-4 flex items-center gap-1.5 text-sm font-bold text-ocean-700">
                    {selected ? <Check aria-hidden="true" className="size-4" /> : null}
                    {method.action}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <h2 className="text-lg font-extrabold">Arrival queue</h2>
              <p className="mt-1 text-sm text-slate-500">Pre-check-in does not count as attendance.</p>
            </div>
            <label className="relative block sm:w-72">
              <span className="sr-only">Search synthetic family records</span>
              <Search aria-hidden="true" className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm outline-none focus:border-ocean-500 focus:ring-4 focus:ring-ocean-100"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search demo records"
                type="search"
                value={query}
              />
            </label>
          </div>
          <div className="divide-y divide-slate-100">
            {initialQueue
              .filter((item) => item.family.toLowerCase().includes(query.toLowerCase()))
              .map((item) => {
                const isComplete = completed.includes(item.id);
                return (
                  <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6" key={item.id}>
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-slate-100 text-sm font-extrabold text-slate-600">
                      {item.children}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold">{item.family}</h3>
                        <Badge tone={isComplete ? "success" : item.status === "labels" ? "warning" : "info"}>
                          {isComplete ? "Handoff confirmed" : item.status === "labels" ? "Needs labels" : "Awaiting handoff"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm text-slate-500">
                        {item.children} {item.children === 1 ? "child" : "children"} · arrived {item.time}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button aria-label={`Print labels for ${item.family}`} size="icon" variant="secondary">
                        <Printer aria-hidden="true" className="size-4" />
                      </Button>
                      <Button
                        disabled={isComplete}
                        onClick={() => setCompleted((items) => [...items, item.id])}
                        variant="ocean"
                      >
                        <Check aria-hidden="true" className="size-4" />
                        {isComplete ? "Confirmed" : "Confirm handoff"}
                      </Button>
                    </div>
                  </div>
                );
              })}
          </div>
        </Card>
      </div>

      <aside className="space-y-5">
        <Card className="bg-ink p-6 text-white">
          <span className="mb-5 grid size-12 place-items-center rounded-2xl bg-white/10 text-sun">
            {selectedMethod === "mobile" ? (
              <QrCode aria-hidden="true" className="size-6" />
            ) : (
              <ScanLine aria-hidden="true" className="size-6" />
            )}
          </span>
          <h2 className="text-lg font-extrabold">Ready for arrivals</h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            The selected flow creates an awaiting-handoff record. A classroom leader must confirm physical arrival.
          </p>
          <Button className="mt-6 w-full bg-white text-ink hover:bg-slate-100">
            {methods.find((method) => method.id === selectedMethod)?.action}
          </Button>
        </Card>
        <Card className="p-5">
          <div className="flex gap-3">
            <CircleHelp aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ocean-600" />
            <div>
              <h2 className="font-extrabold">First-time visitor?</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Use staff-assisted guest registration. The kiosk never exposes existing household records.
              </p>
              <Button className="mt-4" size="sm" variant="secondary">
                Start guest registration
              </Button>
            </div>
          </div>
        </Card>
      </aside>
    </div>
  );
}
