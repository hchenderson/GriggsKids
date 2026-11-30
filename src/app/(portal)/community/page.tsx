import { CalendarDays, Heart, Image as ImageIcon, MessageCircle, Megaphone, Pin, Plus } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Community" };

export default function CommunityPage() {
  return (
    <>
      <PageHeader
        actions={
          <Button variant="ocean">
            <Plus aria-hidden="true" className="size-4" /> New post
          </Button>
        }
        description="A private, chronological ministry board with moderated parent contributions and official updates."
        eyebrow="Engagement"
        title="Community"
      />
      <div className="mx-auto grid max-w-5xl gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="flex items-start gap-4 bg-ink p-6 text-white">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white/10 text-sun">
                <Megaphone aria-hidden="true" className="size-5" />
              </span>
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge className="bg-sun text-ink ring-0">
                    <Pin aria-hidden="true" className="mr-1 size-3" /> Pinned
                  </Badge>
                  <span className="text-sm text-slate-300">Official announcement</span>
                </div>
                <h2 className="text-xl font-extrabold">December family worship schedule</h2>
                <p className="mt-3 leading-7 text-slate-300">
                  This synthetic preview shows how an approved announcement appears to authorized families.
                </p>
              </div>
            </div>
            <div className="flex gap-5 px-6 py-4 text-sm font-semibold text-slate-500">
              <span className="flex items-center gap-1.5"><Heart aria-hidden="true" className="size-4" /> 12</span>
              <span className="flex items-center gap-1.5"><MessageCircle aria-hidden="true" className="size-4" /> 4</span>
            </div>
          </Card>
          <Card className="p-6">
            <div className="mb-4 flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-full bg-ocean-100 text-xs font-extrabold text-ocean-700">ML</span>
              <div>
                <p className="font-extrabold">Ministry Leadership</p>
                <p className="text-xs text-slate-500">Weekly lesson recap · Approved</p>
              </div>
            </div>
            <h2 className="text-lg font-extrabold">Preschool recap: kindness in action</h2>
            <p className="mt-3 leading-7 text-slate-600">
              A short recap, family discussion prompt, and downloadable resource can be shared here without exposing classroom rosters.
            </p>
            <div className="mt-5 flex min-h-44 items-center justify-center rounded-2xl bg-gradient-to-br from-ocean-50 to-slate-100 text-ocean-700">
              <span className="flex items-center gap-2 font-bold"><ImageIcon aria-hidden="true" className="size-5" /> Approved media preview</span>
            </div>
          </Card>
        </div>
        <aside className="space-y-5">
          <Card className="p-5">
            <h2 className="font-extrabold">Moderation queue</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">3 parent posts are pending review. They are not visible to the community.</p>
            <Button className="mt-4 w-full" variant="secondary">Review submissions</Button>
          </Card>
          <Card className="p-5">
            <div className="mb-3 flex items-center gap-2 text-ocean-700">
              <CalendarDays aria-hidden="true" className="size-5" />
              <h2 className="font-extrabold">Scheduled</h2>
            </div>
            <p className="text-sm leading-6 text-slate-600">2 approved posts will publish this week.</p>
          </Card>
        </aside>
      </div>
    </>
  );
}
