import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  CircleDot,
  Clock3,
  Radio,
  ScanLine,
  ShieldCheck,
  UserRoundCheck,
  UsersRound
} from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { demoClassrooms } from "@/lib/demo-data";
import { cn } from "@/lib/utils";

const toneStyles = {
  ocean: "bg-ocean-500",
  sun: "bg-sun",
  coral: "bg-coral-500"
};

export function LiveDashboard() {
  const present = demoClassrooms.reduce((total, room) => total + room.present, 0);
  const awaiting = demoClassrooms.reduce((total, room) => total + room.awaiting, 0);
  const volunteers = demoClassrooms.reduce((total, room) => total + room.volunteers, 0);

  return (
    <>
      <section className="mb-5 overflow-hidden rounded-4xl bg-ink text-white shadow-soft sm:mb-6">
        <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.4fr_1fr] lg:p-10">
          <div className="absolute -right-14 -top-20 size-64 rounded-full bg-ocean-500/20" />
          <div className="absolute bottom-[-7rem] left-[45%] size-56 rounded-full bg-coral-500/15" />
          <div className="relative">
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <Badge className="bg-emerald-400/15 text-emerald-200 ring-emerald-300/25">
                <Radio aria-hidden="true" className="mr-1.5 size-3.5" /> Live service
              </Badge>
              <span className="text-sm font-medium text-slate-300">Synthetic preview data</span>
            </div>
            <p className="mb-2 text-sm font-bold uppercase tracking-[0.15em] text-sun">
              Sunday morning
            </p>
            <h1 className="max-w-2xl text-balance text-3xl font-extrabold tracking-tight sm:text-5xl">
              Every child accounted for, every room in view.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-7 text-slate-300">
              Service operations for November 30 · 10:00 AM–11:20 AM · America/New_York
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild className="bg-white text-ink hover:bg-slate-100" size="lg">
                <Link href="/check-in">
                  <ScanLine aria-hidden="true" className="size-5" /> Open check-in
                </Link>
              </Button>
              <Button
                asChild
                className="border border-white/20 bg-white/5 text-white hover:bg-white/10"
                size="lg"
              >
                <Link href="/classrooms">
                  <UsersRound aria-hidden="true" className="size-5" /> View classrooms
                </Link>
              </Button>
            </div>
          </div>
          <div className="relative grid grid-cols-2 gap-3 self-end">
            {[
              [present, "Present", UserRoundCheck, "text-emerald-300"],
              [awaiting, "Awaiting handoff", Clock3, "text-sun"],
              [volunteers, "Volunteers", UsersRound, "text-ocean-100"],
              ["1", "Staffing warning", AlertTriangle, "text-orange-300"]
            ].map(([value, label, Icon, color]) => {
              const MetricIcon = Icon as typeof UserRoundCheck;
              return (
                <div className="rounded-2xl border border-white/10 bg-white/[0.07] p-4 backdrop-blur" key={label as string}>
                  <MetricIcon aria-hidden="true" className={cn("mb-4 size-5", color as string)} />
                  <p className="text-3xl font-extrabold tracking-tight">{value as string | number}</p>
                  <p className="mt-1 text-sm font-medium text-slate-300">{label as string}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="classrooms-heading">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight" id="classrooms-heading">
                Classroom pulse
              </h2>
              <p className="mt-1 text-sm text-slate-600">Updated moments ago</p>
            </div>
            <Button asChild size="sm" variant="ghost">
              <Link href="/classrooms">All classrooms</Link>
            </Button>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {demoClassrooms.map((room) => {
              const percentage = Math.round((room.present / room.capacity) * 100);
              const staffingReady = room.volunteers >= room.requiredVolunteers;
              return (
                <Card className="p-5" key={room.id}>
                  <div className="mb-5 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-extrabold">{room.name}</h3>
                      <p className="mt-1 text-sm text-slate-500">{room.location}</p>
                    </div>
                    <span className={cn("size-3 rounded-full", toneStyles[room.tone])} />
                  </div>
                  <div className="mb-2 flex items-end justify-between">
                    <div>
                      <span className="text-3xl font-extrabold tracking-tight">{room.present}</span>
                      <span className="ml-1 text-sm font-semibold text-slate-600">/ {room.capacity}</span>
                    </div>
                    <span className="text-sm font-bold text-slate-600">{percentage}%</span>
                  </div>
                  <div className="mb-5 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      aria-label={`${room.name} is ${percentage}% full`}
                      className={cn("h-full rounded-full", toneStyles[room.tone])}
                      role="img"
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-4 text-sm">
                    <span className="font-medium text-slate-500">{room.awaiting} awaiting</span>
                    <span
                      className={cn(
                        "flex items-center gap-1.5 font-bold",
                        staffingReady ? "text-emerald-700" : "text-amber-700"
                      )}
                    >
                      {staffingReady ? (
                        <CheckCircle2 aria-hidden="true" className="size-4" />
                      ) : (
                        <AlertTriangle aria-hidden="true" className="size-4" />
                      )}
                      {room.volunteers}/{room.requiredVolunteers} staff
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>

        <aside className="space-y-5">
          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-extrabold">Needs attention</h2>
            </div>
            <div className="divide-y divide-slate-100">
              <Link className="flex gap-3 p-5 hover:bg-slate-50" href="/volunteers">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700">
                  <AlertTriangle aria-hidden="true" className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold">Preschool needs one volunteer</span>
                  <span className="mt-1 block text-xs leading-5 text-slate-500">Ratio warning · 18 minutes ago</span>
                </span>
                <ArrowUpRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-slate-400" />
              </Link>
              <Link className="flex gap-3 p-5 hover:bg-slate-50" href="/families">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-ocean-50 text-ocean-700">
                  <CircleDot aria-hidden="true" className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold">3 registrations to review</span>
                  <span className="mt-1 block text-xs leading-5 text-slate-500">No household details exposed</span>
                </span>
                <ArrowUpRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-slate-400" />
              </Link>
            </div>
          </Card>

          <Card className="bg-ocean-50 p-5 shadow-none">
            <ShieldCheck aria-hidden="true" className="mb-4 size-6 text-ocean-700" />
            <h2 className="font-extrabold text-ocean-700">Safeguarding checks active</h2>
            <p className="mt-2 text-sm leading-6 text-ocean-700/80">
              Pickup credentials are service-bound, short-lived, and require staff verification.
            </p>
          </Card>
        </aside>
      </div>
    </>
  );
}
