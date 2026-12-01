"use client";

import { getNextAttendanceState, type AttendanceState } from "@griggs-kids/domain";
import {
  AlertTriangle,
  Baby,
  Check,
  ClipboardCheck,
  FileWarning,
  MessageSquareWarning,
  MoreHorizontal,
  MoveRight,
  ShieldCheck,
  UserRoundCheck
} from "lucide-react";
import { useMemo, useState } from "react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { demoRoster } from "@/lib/demo-data";

const stateLabels: Record<AttendanceState, string> = {
  pre_checked_in: "Pre-checked",
  checked_in: "Awaiting handoff",
  present: "Present",
  pickup_requested: "Pickup requested",
  checked_out: "Checked out",
  cancelled: "Cancelled",
  no_show: "No-show"
};

export function ClassroomRoster() {
  const [states, setStates] = useState<Record<string, AttendanceState>>(
    Object.fromEntries(demoRoster.map((child) => [child.id, child.state]))
  );
  const [headcount, setHeadcount] = useState<number | null>(null);

  const presentCount = useMemo(
    () => Object.values(states).filter((state) => state === "present" || state === "pickup_requested").length,
    [states]
  );

  function transition(childId: string, action: "confirm_handoff" | "request_pickup") {
    setStates((current) => {
      const next = getNextAttendanceState(current[childId] ?? null, action);
      return next ? { ...current, [childId]: next } : current;
    });
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-extrabold">Preschool</h2>
              <Badge tone="warning">1 staff needed</Badge>
            </div>
            <p className="mt-1 text-sm text-slate-500">Room 108 · Live synthetic roster</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setHeadcount(presentCount)} variant="secondary">
              <ClipboardCheck aria-hidden="true" className="size-4" /> Headcount
            </Button>
            <Button asChild variant="ocean">
              <Link href="/classrooms/assistance">
                <MessageSquareWarning aria-hidden="true" className="size-4" /> Request parent
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/classrooms/incidents">
                <FileWarning aria-hidden="true" className="size-4" /> Report incident
              </Link>
            </Button>
          </div>
        </div>

        {headcount !== null ? (
          <div className="flex items-center justify-between gap-4 border-b border-emerald-100 bg-emerald-50 px-5 py-4 text-sm text-emerald-800 sm:px-6">
            <span className="flex items-center gap-2 font-bold">
              <ShieldCheck aria-hidden="true" className="size-4" /> Headcount recorded: {headcount} children
            </span>
            <button className="font-bold underline underline-offset-4" onClick={() => setHeadcount(null)} type="button">
              Dismiss
            </button>
          </div>
        ) : null}

        <div className="divide-y divide-slate-100">
          {demoRoster.map((child) => {
            const state = states[child.id] ?? child.state;
            const awaiting = state === "checked_in";
            const pickup = state === "pickup_requested";
            return (
              <article className="p-5 sm:p-6" key={child.id}>
                <div className="flex items-start gap-3 sm:gap-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ocean-50 text-sm font-extrabold text-ocean-700">
                    {child.displayName.split(" ").slice(-1)[0]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-extrabold">{child.displayName}</h3>
                      <Badge tone={pickup ? "warning" : awaiting ? "info" : "success"}>
                        {stateLabels[state]}
                      </Badge>
                      {child.alert ? (
                        <Badge tone="danger">
                          <AlertTriangle aria-hidden="true" className="mr-1 size-3" /> {child.alert}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-slate-500">
                      Checked in {child.checkedInAt} · {child.guardianStatus}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {awaiting ? (
                        <Button onClick={() => transition(child.id, "confirm_handoff")} size="sm" variant="ocean">
                          <UserRoundCheck aria-hidden="true" className="size-4" /> Confirm arrival
                        </Button>
                      ) : null}
                      {state === "present" ? (
                        <Button onClick={() => transition(child.id, "request_pickup")} size="sm" variant="secondary">
                          <Baby aria-hidden="true" className="size-4" /> Request pickup
                        </Button>
                      ) : null}
                      {pickup ? (
                        <Button size="sm" variant="primary">
                          <Check aria-hidden="true" className="size-4" /> Verify credential
                        </Button>
                      ) : null}
                      <Button aria-label={`Transfer ${child.displayName}`} size="sm" variant="ghost">
                        <MoveRight aria-hidden="true" className="size-4" /> Transfer
                      </Button>
                      <Button aria-label={`More actions for ${child.displayName}`} size="icon" variant="ghost">
                        <MoreHorizontal aria-hidden="true" className="size-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </Card>

      <aside className="space-y-5">
        <Card className="p-5">
          <h2 className="font-extrabold">Room status</h2>
          <dl className="mt-4 space-y-4">
            {[
              ["Physically present", presentCount],
              ["Awaiting handoff", Object.values(states).filter((state) => state === "checked_in").length],
              ["Volunteers", "3 / 4"],
              ["Capacity", "14 / 18"]
            ].map(([label, value]) => (
              <div className="flex items-center justify-between" key={label as string}>
                <dt className="text-sm text-slate-500">{label as string}</dt>
                <dd className="font-extrabold">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card className="border-amber-200 bg-amber-50 p-5 shadow-none">
          <AlertTriangle aria-hidden="true" className="mb-3 size-5 text-amber-700" />
          <h2 className="font-extrabold text-amber-900">Below staffing target</h2>
          <p className="mt-2 text-sm leading-6 text-amber-800">
            One cleared preschool volunteer is needed to meet the configured ratio.
          </p>
          <Button className="mt-4" size="sm" variant="secondary">
            Find eligible volunteer
          </Button>
        </Card>
      </aside>
    </div>
  );
}
