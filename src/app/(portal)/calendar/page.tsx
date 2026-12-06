import { CalendarPlus, Clock3, MapPin } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { LiveServiceAdministration } from "@/components/calendar/service-administration-center";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { isFirebaseConfigured } from "@/lib/firebase/client";

export const metadata: Metadata = { title: "Calendar" };

const events = [
  ["30", "NOV", "Sunday Morning", "10:00 AM–11:20 AM", "Main campus", "Live"],
  ["03", "DEC", "Wednesday Kids Club", "6:30 PM–8:00 PM", "Education wing", "Open"],
  ["07", "DEC", "Sunday Morning", "10:00 AM–11:20 AM", "Main campus", "Scheduled"],
  ["13", "DEC", "Family Christmas Night", "5:00 PM–7:30 PM", "Fellowship hall", "Registration open"]
] as const;

export default function CalendarPage() {
  if (isFirebaseConfigured()) {
    return (
      <>
        <PageHeader
          description="Recurring and one-time services generate immutable, time-zone-aware instances for ministry operations."
          eyebrow="Planning"
          title="Services"
        />
        <LiveServiceAdministration />
      </>
    );
  }
  return (
    <>
      <PageHeader
        actions={
          <Button variant="ocean">
            <CalendarPlus aria-hidden="true" className="size-4" /> New event
          </Button>
        }
        description="Recurring services and one-time events preserve their historical configuration and organization time zone."
        eyebrow="Planning"
        title="Calendar"
      />
      <Card className="mx-auto max-w-5xl overflow-hidden">
        <div className="border-b border-slate-100 p-5 sm:p-6">
          <h2 className="text-lg font-extrabold">Upcoming</h2>
          <p className="mt-1 text-sm text-slate-500">America/New_York · daylight-saving aware</p>
        </div>
        <div className="divide-y divide-slate-100">
          {events.map(([day, month, name, time, location, status]) => (
            <article className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6" key={`${day}-${name}`}>
              <time className="grid size-16 shrink-0 place-items-center rounded-2xl bg-ocean-50 text-center text-ocean-700">
                <span><span className="block text-xl font-extrabold leading-5">{day}</span><span className="text-xs font-bold">{month}</span></span>
              </time>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-extrabold">{name}</h3>
                  <Badge tone={status === "Live" ? "success" : status.includes("open") ? "info" : "neutral"}>{status}</Badge>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-500">
                  <span className="flex items-center gap-1.5"><Clock3 aria-hidden="true" className="size-4" /> {time}</span>
                  <span className="flex items-center gap-1.5"><MapPin aria-hidden="true" className="size-4" /> {location}</span>
                </div>
              </div>
              <Button variant="secondary">Manage</Button>
            </article>
          ))}
        </div>
      </Card>
    </>
  );
}
