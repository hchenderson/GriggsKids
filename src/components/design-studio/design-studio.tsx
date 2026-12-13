"use client";

import {
  ArrowUpRight,
  Bell,
  Check,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Home,
  LayoutGrid,
  LockKeyhole,
  Menu,
  MoreHorizontal,
  Search,
  Sparkles
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import * as React from "react";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

import { getFirebaseServices, isFirebaseConfigured } from "@/lib/firebase/client";
import { cn } from "@/lib/utils";

export const conceptIds = ["baseline", "companion", "desk", "gathering", "unified"] as const;
export type ConceptId = (typeof conceptIds)[number];

export const screenIds = [
  "admin-dashboard",
  "parent-dashboard",
  "check-in",
  "pickup",
  "roster",
  "family",
  "volunteers",
  "community",
  "reports"
] as const;
export type ScreenId = (typeof screenIds)[number];
type Viewport = "desktop" | "tablet" | "mobile";

type ScreenDefinition = {
  id: ScreenId;
  label: string;
  eyebrow: string;
  title: string;
  description: string;
  connectedRoute: string;
};

const screens: readonly ScreenDefinition[] = [
  { id: "admin-dashboard", label: "Administrator dashboard", eyebrow: "Ministry desk", title: "Sunday, in one clear view", description: "A calm operating picture for the people who keep the morning moving.", connectedRoute: "/dashboard" },
  { id: "parent-dashboard", label: "Parent dashboard", eyebrow: "Ministry companion", title: "Your Sunday, ready", description: "The next useful thing is always close: check in, find your room, or open a pickup pass.", connectedRoute: "/dashboard" },
  { id: "check-in", label: "Mobile check-in", eyebrow: "Arrival", title: "Check in your family", description: "A focused, one-handed path from welcome to classroom.", connectedRoute: "/check-in" },
  { id: "pickup", label: "Digital pickup pass", eyebrow: "Family safety", title: "Ready for pickup", description: "A private credential view with the release state made unmistakable.", connectedRoute: "/pickup" },
  { id: "roster", label: "Classroom attendance roster", eyebrow: "Live classroom", title: "Room 2 · Seedlings", description: "Confirm arrival and see only the children assigned to this room.", connectedRoute: "/classrooms" },
  { id: "family", label: "Family administration", eyebrow: "Family records", title: "Park household", description: "Relationships, permissions, and requests are understandable at a glance.", connectedRoute: "/families" },
  { id: "volunteers", label: "Volunteer scheduling", eyebrow: "Serving", title: "Sunday schedule", description: "Make coverage visible without turning the morning into a spreadsheet exercise.", connectedRoute: "/volunteers" },
  { id: "community", label: "Community feed", eyebrow: "Gathering place", title: "A week worth sharing", description: "A private community rhythm with moderation and consent boundaries kept close.", connectedRoute: "/community" },
  { id: "reports", label: "Reporting and analytics", eyebrow: "Stewardship", title: "Patterns worth noticing", description: "Actionable summaries grounded in the same authoritative records as operations.", connectedRoute: "/reports" }
];

const conceptMeta: Record<ConceptId, { label: string; short: string; philosophy: string; accent: string; surface: string; ink: string }> = {
  baseline: {
    label: "Current baseline",
    short: "Functional closure",
    philosophy: "The existing Griggs Kids interface, included so owner review compares composition as well as color.",
    accent: "#167f83",
    surface: "#f4f7f9",
    ink: "#15263b"
  },
  companion: {
    label: "Ministry Companion",
    short: "Warm family-first",
    philosophy: "A welcoming, mobile-first family surface where the next safe action is obvious and personal.",
    accent: "#c56f52",
    surface: "#fbf6ef",
    ink: "#293d3e"
  },
  desk: {
    label: "Ministry Desk",
    short: "Structured operations",
    philosophy: "A composed operations desk with typographic hierarchy, dense but breathable tables, and clear control points.",
    accent: "#155e75",
    surface: "#eaf0f2",
    ink: "#1e293b"
  },
  gathering: {
    label: "Gathering Place",
    short: "Editorial community",
    philosophy: "A publication-inspired community surface that gives people, stories, and ministry rhythm room to breathe.",
    accent: "#a44b2a",
    surface: "#f8f3ea",
    ink: "#342d2a"
  },
  unified: {
    label: "Unified Griggs Kids",
    short: "Companion · desk · gathering",
    philosophy: "One connected product: companion warmth for families, desk clarity for operations, and gathering-place character for community.",
    accent: "#167f83",
    surface: "#f5f7f6",
    ink: "#15263b"
  }
};

const conceptLinks = conceptIds.map((id) => ({ id, ...conceptMeta[id] }));

const metrics = {
  "admin-dashboard": ["18 expected", "14 present", "2 follow-ups", "3 rooms"],
  "parent-dashboard": ["2 children", "10:00 AM", "Room 2", "Pass ready"],
  "check-in": ["2 children", "2 eligible", "Room 2", "Open"],
  pickup: ["1 pass", "Verified", "2:40 PM", "Safe to show"],
  roster: ["6 expected", "5 present", "1 arriving", "4 / 8 seats"],
  family: ["2 children", "2 guardians", "1 caregiver", "Verified"],
  volunteers: ["12 assigned", "9 confirmed", "1 substitute", "2 gaps"],
  community: ["8 posts", "3 awaiting review", "92% consent", "4 resources"],
  reports: ["84% present", "6 rooms", "11 volunteers", "7 forms due"]
} satisfies Record<ScreenId, string[]>;

const syntheticNames = ["Milo Park", "Juniper Park", "Avery Bell", "Noah Bell", "Sage Chen"];

function PrototypeButton({ children, className, onAction, style }: { children: ReactNode; className?: string; onAction: () => void; style?: CSSProperties }) {
  return <button className={cn("inline-flex min-h-10 items-center gap-2 rounded-xl border border-current/15 px-4 text-sm font-bold transition hover:-translate-y-0.5 hover:shadow-sm", className)} onClick={onAction} style={style} type="button">{children}</button>;
}

function StatusLine({ label, value, tone = "quiet" }: { label: string; value: string; tone?: "quiet" | "good" | "warn" }) {
  return <div className="flex items-center justify-between gap-3 border-b border-current/10 py-3 text-sm last:border-0"><span className="opacity-65">{label}</span><span className={cn("font-bold", tone === "good" && "text-emerald-700", tone === "warn" && "text-amber-700")}>{value}</span></div>;
}

function MiniBars({ values, accent }: { values: number[]; accent: string }) {
  return <div aria-label="Synthetic trend preview" className="flex h-24 items-end gap-2" role="img">{values.map((value, index) => <span className="min-w-3 flex-1 rounded-t-md opacity-85" key={`${value}-${index}`} style={{ backgroundColor: accent, height: `${value}%` }} />)}</div>;
}

function ConceptMark({ concept }: { concept: ConceptId }) {
  const meta = conceptMeta[concept];
  return <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-[1.1rem] bg-white text-sm font-black shadow-sm" style={{ color: meta.accent }}>GK</span><span><span className="block text-sm font-black tracking-tight">Griggs Kids</span><span className="block text-[10px] font-bold uppercase tracking-[0.18em] opacity-55">{meta.short}</span></span></div>;
}

function CompanionChrome({ concept, onAction }: { concept: ConceptId; onAction: () => void }) {
  return <div className="flex items-center justify-between border-b border-current/10 pb-5"><ConceptMark concept={concept} /><div className="hidden items-center gap-5 text-sm font-bold opacity-70 md:flex"><span>My family</span><span>Community</span><span>Help</span></div><PrototypeButton className="border-transparent bg-white/75" onAction={onAction}><Bell className="size-4" /> Updates</PrototypeButton></div>;
}

function DeskChrome({ concept, onAction }: { concept: ConceptId; onAction: () => void }) {
  return <div className="flex items-center justify-between border-b border-current/15 pb-4"><div className="flex items-center gap-8"><ConceptMark concept={concept} /><div className="hidden items-center gap-4 text-xs font-bold uppercase tracking-[0.14em] opacity-60 lg:flex"><span className="border-b-2 border-current pb-4">Operations</span><span>People</span><span>Planning</span></div></div><div className="flex items-center gap-2"><PrototypeButton className="hidden border-transparent bg-white/70 sm:inline-flex" onAction={onAction}><Search className="size-4" /> Search</PrototypeButton><PrototypeButton className="border-transparent bg-white/70" onAction={onAction}><MoreHorizontal className="size-4" /></PrototypeButton></div></div>;
}

function GatheringChrome({ concept, onAction }: { concept: ConceptId; onAction: () => void }) {
  return <div className="flex items-center justify-between border-b-2 border-current/70 pb-4"><ConceptMark concept={concept} /><div className="hidden items-center gap-6 font-serif text-lg md:flex"><span>Stories</span><span>Serve</span><span>Resources</span></div><PrototypeButton className="border-current/20 bg-transparent" onAction={onAction}><Menu className="size-4" /> Menu</PrototypeButton></div>;
}

function BaselineChrome({ concept, onAction }: { concept: ConceptId; onAction: () => void }) {
  return <div className="flex items-center justify-between border-b border-slate-200 pb-4"><ConceptMark concept={concept} /><PrototypeButton className="border-slate-200 bg-white" onAction={onAction}><LayoutGrid className="size-4" /> View menu</PrototypeButton></div>;
}

function UnifiedChrome({ concept, onAction }: { concept: ConceptId; onAction: () => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-4 border-b border-current/15 pb-4"><div className="flex items-center gap-8"><ConceptMark concept={concept} /><nav aria-label="Unified preview navigation" className="hidden items-center gap-5 text-sm font-bold md:flex"><span className="border-b-2 border-current pb-4">Today</span><span className="opacity-60">People</span><span className="opacity-60">Gather</span></nav></div><div className="flex items-center gap-2"><span className="hidden text-xs font-bold uppercase tracking-[0.12em] opacity-55 sm:inline">One system · three rhythms</span><PrototypeButton className="border-transparent bg-white/80" onAction={onAction}><Bell className="size-4" /> Updates</PrototypeButton></div></div>;
}

function DashboardScreen({ concept, screen, onAction }: { concept: ConceptId; screen: ScreenDefinition; onAction: () => void }) {
  const meta = conceptMeta[concept];
  const parent = screen.id === "parent-dashboard";
  const editorial = concept === "gathering";
  return <div className={cn("space-y-6", editorial && "grid gap-7 lg:grid-cols-[1.2fr_0.8fr] lg:items-start") }>
    <div className={cn(editorial && "lg:col-span-2") }><p className="text-xs font-bold uppercase tracking-[0.2em] opacity-60">{screen.eyebrow}</p><div className="mt-3 flex flex-wrap items-end justify-between gap-5"><div><h2 className={cn("max-w-2xl text-3xl font-black tracking-tight sm:text-4xl", (concept === "companion" || editorial) && "font-serif font-semibold tracking-[-0.03em]")}>{screen.title}</h2><p className="mt-2 max-w-xl text-sm leading-6 opacity-70">{screen.description}</p></div><PrototypeButton className="border-transparent text-white" onAction={onAction} style={{ backgroundColor: meta.accent } as React.CSSProperties}>{parent ? "Start check-in" : "Open live operations"}<ArrowUpRight className="size-4" /></PrototypeButton></div></div>
    <div className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-4", editorial && "lg:col-span-2")}>{metrics[screen.id].map((metric, index) => <div className={cn("border border-current/10 bg-white/65 p-4", concept === "companion" ? "rounded-[1.4rem]" : concept === "desk" ? "rounded-md" : editorial ? "rounded-none border-x-0 border-t-0 bg-transparent px-0" : "rounded-2xl")} key={metric}><span className="block text-2xl font-black tracking-tight">{metric.split(" ")[0]}</span><span className="mt-1 block text-xs font-bold uppercase tracking-[0.12em] opacity-55">{metric.split(" ").slice(1).join(" ")}</span><span className={cn("mt-3 block h-1 w-10 rounded-full", index === 0 && "w-16")} style={{ backgroundColor: meta.accent }} /></div>)}</div>
    <div className={cn("grid gap-5", editorial ? "lg:col-span-2 lg:grid-cols-[1.15fr_0.85fr]" : "lg:grid-cols-[1.25fr_0.75fr]") }><div className={cn("border border-current/10 bg-white/75 p-5", concept === "companion" ? "rounded-[1.8rem]" : concept === "desk" ? "rounded-md" : editorial ? "border-x-0 border-y-2 bg-transparent px-0" : "rounded-2xl")}><div className="flex items-center justify-between gap-3"><div><h3 className="text-lg font-black">{parent ? "Your family" : editorial ? "This week at Griggs Kids" : "Morning pulse"}</h3><p className="mt-1 text-sm opacity-60">Synthetic preview data · prototype surface</p></div><ChevronRight className="size-5 opacity-45" /></div>{parent ? <div className="mt-6 grid gap-3 sm:grid-cols-2">{syntheticNames.slice(0, 2).map((name) => <div className="flex items-center justify-between gap-3 border-b border-current/10 py-3" key={name}><span className="font-bold">{name}</span><span className="text-xs font-bold uppercase tracking-wide opacity-55">Room 2</span></div>)}</div> : <div className="mt-6"><MiniBars accent={meta.accent} values={[42, 58, 52, 76, 68, 86, 74, 92]} /><div className="mt-3 flex justify-between text-xs font-bold uppercase tracking-[0.12em] opacity-50"><span>8:30</span><span>Now</span></div></div>}</div><div className={cn("border border-current/10 bg-white/55 p-5", concept === "companion" ? "rounded-[1.8rem]" : concept === "desk" ? "rounded-md" : editorial ? "rounded-none" : "rounded-2xl")}><div className="flex items-center gap-2"><CircleCheck className="size-5" style={{ color: meta.accent }} /><h3 className="font-black">{parent ? "Next up" : "Needs attention"}</h3></div><div className="mt-5 space-y-1"><StatusLine label={parent ? "Check-in" : "Unconfirmed arrivals"} value={parent ? "Open" : "2 children"} tone="good" /><StatusLine label={parent ? "Pickup pass" : "Classroom 2"} value={parent ? "Ready" : "1 seat left"} tone="warn" /><StatusLine label={parent ? "Forms" : "Headcount"} value={parent ? "1 due" : "On track"} /></div></div></div>
  </div>;
}

function CheckInScreen({ concept, screen, onAction }: { concept: ConceptId; screen: ScreenDefinition; onAction: () => void }) {
  const meta = conceptMeta[concept];
  const isPickup = screen.id === "pickup";
  const names = isPickup ? ["Milo Park", "Juniper Park"] : syntheticNames.slice(0, 3);
  return <div className="space-y-6"><div><p className="text-xs font-bold uppercase tracking-[0.2em] opacity-60">{screen.eyebrow}</p><h2 className={cn("mt-3 text-3xl font-black tracking-tight sm:text-4xl", (concept === "companion" || concept === "gathering") && "font-serif font-semibold tracking-[-0.03em]")}>{screen.title}</h2><p className="mt-2 max-w-xl text-sm leading-6 opacity-70">{screen.description}</p></div><div className={cn("border border-current/10 bg-white/75 p-5", concept === "companion" ? "rounded-[2rem]" : concept === "desk" ? "rounded-md" : concept === "gathering" ? "rounded-none border-x-0 border-y-2" : "rounded-2xl")}><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-black">{isPickup ? "Park family · Sunday morning" : "Select children"}</h3><p className="mt-1 text-sm opacity-60">10:00 AM service · Main campus · Synthetic record</p></div><span className="rounded-full px-3 py-1 text-xs font-bold" style={{ backgroundColor: `${meta.accent}18`, color: meta.accent }}>{isPickup ? "Credential-required" : "Pre-check-in open"}</span></div><div className="mt-5 divide-y divide-current/10">{names.map((name, index) => <div className="flex items-center gap-4 py-4 first:pt-0 last:pb-0" key={name}><span className="grid size-11 shrink-0 place-items-center rounded-full text-sm font-black" style={{ backgroundColor: `${meta.accent}18`, color: meta.accent }}>{name.split(" ").map((part) => part[0]).join("")}</span><div className="min-w-0 flex-1"><p className="font-bold">{name}</p><p className="text-xs opacity-60">{isPickup ? "Pass ready · Room 2" : index === 2 ? "Needs classroom recommendation" : "Eligible · Room 2"}</p></div>{isPickup ? <span className="text-right text-xs font-bold uppercase tracking-wide opacity-60">{index === 0 ? "Ready" : "Released"}</span> : <PrototypeButton className="border-transparent text-white" onAction={onAction} style={{ backgroundColor: meta.accent } as React.CSSProperties}>{index === 2 ? "Review" : "Select"}</PrototypeButton>}</div>)}</div>{isPickup ? <div className="mt-6 border-t border-current/10 pt-5"><div className="flex items-center gap-3"><LockKeyhole className="size-5" style={{ color: meta.accent }} /><div><p className="font-black">Show only to authorized staff</p><p className="text-sm opacity-60">This prototype obscures the credential value. The connected pickup route performs current authorization and release checks.</p></div></div><PrototypeButton className="mt-5 border-transparent text-white" onAction={onAction} style={{ backgroundColor: meta.accent } as React.CSSProperties}>Open connected pickup</PrototypeButton></div> : <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-current/10 pt-5"><p className="text-sm font-bold opacity-65">2 children selected · classroom eligibility is checked on the server.</p><PrototypeButton className="border-transparent text-white" onAction={onAction} style={{ backgroundColor: meta.accent } as React.CSSProperties}>Continue</PrototypeButton></div>}</div></div>;
}

function RosterScreen({ concept, screen, onAction }: { concept: ConceptId; screen: ScreenDefinition; onAction: () => void }) {
  const meta = conceptMeta[concept];
  const rows = [["Milo Park", "Present", "8:52 AM"], ["Juniper Park", "Awaiting arrival", "—"], ["Avery Bell", "Present", "8:56 AM"], ["Noah Bell", "Transferred", "9:01 AM"]];
  return <div className="space-y-6"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.2em] opacity-60">{screen.eyebrow}</p><h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">{screen.title}</h2><p className="mt-2 text-sm opacity-70">{screen.description}</p></div><PrototypeButton className="border-transparent text-white" onAction={onAction} style={{ backgroundColor: meta.accent } as React.CSSProperties}><ClipboardList className="size-4" /> Record headcount</PrototypeButton></div><div className={cn("overflow-hidden border border-current/10 bg-white/75", concept === "companion" ? "rounded-[1.8rem]" : concept === "desk" ? "rounded-md" : concept === "gathering" ? "rounded-none border-x-0 border-y-2" : "rounded-2xl")}><div className="grid grid-cols-[1fr_auto_auto] gap-4 border-b border-current/10 px-5 py-3 text-xs font-bold uppercase tracking-[0.12em] opacity-55"><span>Child</span><span>Status</span><span>Time</span></div>{rows.map(([name, status, time]) => <div className="grid grid-cols-[1fr_auto_auto] items-center gap-4 border-b border-current/10 px-5 py-4 last:border-0" key={name}><span className="font-bold">{name}</span><span className={cn("text-xs font-bold", status === "Present" ? "text-emerald-700" : status === "Awaiting arrival" ? "text-amber-700" : "opacity-60")}>{status}</span><span className="text-xs font-bold opacity-55">{time}</span></div>)}</div></div>;
}

function DirectoryScreen({ concept, screen, onAction }: { concept: ConceptId; screen: ScreenDefinition; onAction: () => void }) {
  const meta = conceptMeta[concept];
  const family = screen.id === "family";
  const rows: [string, string, string][] = family ? [["Park household", "2 children", "Verified"], ["Bell household", "2 children", "Review due"], ["Chen household", "1 child", "Active"]] : [["Maya Stone", "Room 2 · 9:00 AM", "Confirmed"], ["Jordan Lee", "Room 1 · 9:00 AM", "Awaiting"], ["Riley Kim", "Room 3 · 10:30 AM", "Substitute"]];
  return <div className="space-y-6"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.2em] opacity-60">{screen.eyebrow}</p><h2 className={cn("mt-3 text-3xl font-black tracking-tight sm:text-4xl", concept === "gathering" && "font-serif font-semibold")}>{screen.title}</h2><p className="mt-2 text-sm opacity-70">{screen.description}</p></div><PrototypeButton className="border-transparent text-white" onAction={onAction} style={{ backgroundColor: meta.accent } as React.CSSProperties}>{family ? "New household" : "Add assignment"}<ArrowUpRight className="size-4" /></PrototypeButton></div><div className={cn("border border-current/10 bg-white/75 p-5", concept === "companion" ? "rounded-[1.8rem]" : concept === "desk" ? "rounded-md" : concept === "gathering" ? "rounded-none border-x-0 border-y-2 px-0" : "rounded-2xl")}><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2 rounded-xl border border-current/10 bg-white/60 px-3 py-2 text-sm opacity-70"><Search className="size-4" /> Search {family ? "families" : "volunteers"}</div><span className="text-xs font-bold uppercase tracking-[0.12em] opacity-55">{family ? "15 synthetic households" : "Week of Dec 14"}</span></div><div className="divide-y divide-current/10">{rows.map(([name, detail, status]) => <div className="flex flex-wrap items-center gap-3 py-4 first:pt-0 last:pb-0" key={name}><span className="grid size-10 place-items-center rounded-xl text-sm font-black" style={{ backgroundColor: `${meta.accent}18`, color: meta.accent }}>{name.split(" ").map((part) => part[0]).join("")}</span><div className="min-w-0 flex-1"><p className="font-bold">{name}</p><p className="text-xs opacity-60">{detail}</p></div><span className="text-xs font-bold uppercase tracking-wide opacity-60">{status}</span><button aria-label={`Open ${name}`} className="rounded-lg p-2 opacity-55 hover:bg-black/5 hover:opacity-100" onClick={onAction} type="button"><ChevronRight className="size-4" /></button></div>)}</div></div></div>;
}

function CommunityOrReportsScreen({ concept, screen, onAction }: { concept: ConceptId; screen: ScreenDefinition; onAction: () => void }) {
  const meta = conceptMeta[concept];
  const community = screen.id === "community";
  return <div className="space-y-6"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.2em] opacity-60">{screen.eyebrow}</p><h2 className={cn("mt-3 text-3xl font-black tracking-tight sm:text-4xl", concept === "gathering" && "font-serif font-semibold")}>{screen.title}</h2><p className="mt-2 max-w-xl text-sm leading-6 opacity-70">{screen.description}</p></div><PrototypeButton className="border-transparent text-white" onAction={onAction} style={{ backgroundColor: meta.accent } as React.CSSProperties}>{community ? "Create post" : "Export report"}<ArrowUpRight className="size-4" /></PrototypeButton></div>{community ? <div className={cn("grid gap-5 lg:grid-cols-[1.3fr_0.7fr]", concept === "gathering" && "lg:grid-cols-[1fr_1.1fr]")}><article className={cn("border border-current/10 bg-white/75 p-5", concept === "companion" ? "rounded-[2rem]" : concept === "desk" ? "rounded-md" : concept === "gathering" ? "rounded-none border-x-0 border-y-2 p-0 pb-5" : "rounded-2xl")}><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-full text-sm font-black" style={{ backgroundColor: `${meta.accent}18`, color: meta.accent }}>GK</span><div><p className="font-black">Griggs Kids team</p><p className="text-xs opacity-55">Published 18 minutes ago · Sunday families</p></div></div><div className="mt-6 aspect-[16/8] w-full" style={{ background: `linear-gradient(120deg, ${meta.accent} 0 38%, #e6d7c4 38% 66%, #e9efe9 66%)` }} /><h3 className={cn("mt-5 text-2xl font-black", concept === "gathering" && "font-serif font-semibold")}>A room full of welcome</h3><p className="mt-2 max-w-xl text-sm leading-6 opacity-70">Synthetic community story preview. Photography consent and audience authorization remain connected backend decisions.</p><div className="mt-5 flex items-center gap-4 text-xs font-bold uppercase tracking-[0.12em] opacity-55"><span>24 reactions</span><span>6 comments</span></div></article><aside className={cn("border border-current/10 bg-white/60 p-5", concept === "companion" ? "rounded-[2rem]" : concept === "desk" ? "rounded-md" : concept === "gathering" ? "rounded-none" : "rounded-2xl")}><h3 className="font-black">Moderation desk</h3><div className="mt-4 space-y-1"><StatusLine label="Awaiting review" value="3 posts" tone="warn" /><StatusLine label="Consent ready" value="92%" tone="good" /><StatusLine label="Private resources" value="4" /></div><PrototypeButton className="mt-5 w-full" onAction={onAction}>Review queue</PrototypeButton></aside></div> : <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]"><div className={cn("border border-current/10 bg-white/75 p-5", concept === "companion" ? "rounded-[2rem]" : concept === "desk" ? "rounded-md" : concept === "gathering" ? "rounded-none border-x-0 border-y-2" : "rounded-2xl")}><div className="flex items-center justify-between"><div><h3 className="font-black">Attendance trend</h3><p className="mt-1 text-sm opacity-60">Last eight eligible services · synthetic aggregate</p></div><span className="text-2xl font-black" style={{ color: meta.accent }}>84%</span></div><div className="mt-8"><MiniBars accent={meta.accent} values={[51, 63, 59, 68, 72, 70, 79, 84]} /></div></div><div className={cn("border border-current/10 bg-white/60 p-5", concept === "companion" ? "rounded-[2rem]" : concept === "desk" ? "rounded-md" : concept === "gathering" ? "rounded-none" : "rounded-2xl")}><h3 className="font-black">Reports to review</h3><div className="mt-4 space-y-1"><StatusLine label="Volunteer gaps" value="2 rooms" tone="warn" /><StatusLine label="Forms due" value="7 families" /><StatusLine label="Returning families" value="68%" tone="good" /></div><PrototypeButton className="mt-5 w-full" onAction={onAction}>Open report details</PrototypeButton></div></div>}</div>;
}

function ConceptCanvas({ concept, screen, onAction }: { concept: ConceptId; screen: ScreenDefinition; onAction: () => void }) {
  const meta = conceptMeta[concept];
  const chrome = concept === "companion" ? <CompanionChrome concept={concept} onAction={onAction} /> : concept === "desk" ? <DeskChrome concept={concept} onAction={onAction} /> : concept === "gathering" ? <GatheringChrome concept={concept} onAction={onAction} /> : concept === "unified" ? <UnifiedChrome concept={concept} onAction={onAction} /> : <BaselineChrome concept={concept} onAction={onAction} />;
  const body = ["admin-dashboard", "parent-dashboard"].includes(screen.id) ? <DashboardScreen concept={concept} screen={screen} onAction={onAction} /> : screen.id === "check-in" || screen.id === "pickup" ? <CheckInScreen concept={concept} screen={screen} onAction={onAction} /> : screen.id === "roster" ? <RosterScreen concept={concept} screen={screen} onAction={onAction} /> : ["family", "volunteers"].includes(screen.id) ? <DirectoryScreen concept={concept} screen={screen} onAction={onAction} /> : <CommunityOrReportsScreen concept={concept} screen={screen} onAction={onAction} />;
  return <section aria-label={`${meta.label} ${screen.label}`} className={cn("min-h-[38rem] overflow-hidden p-5 sm:p-8", concept === "companion" ? "bg-[#fbf6ef]" : concept === "desk" ? "bg-[#eaf0f2]" : concept === "gathering" ? "bg-[#f8f3ea]" : concept === "unified" ? "bg-[#f5f7f6]" : "bg-[#f4f7f9]")} style={{ color: meta.ink }}><div className="mx-auto max-w-6xl">{chrome}<div className="mt-8">{body}</div></div></section>;
}

function ConceptCard({ concept, screen, onAction }: { concept: ConceptId; screen: ScreenDefinition; onAction: () => void }) {
  return <div className="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-white shadow-[0_18px_50px_rgba(21,38,59,0.10)]"><div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3"><div><p className="text-xs font-black uppercase tracking-[0.14em] text-slate-500">{conceptMeta[concept].label}</p><p className="mt-0.5 text-xs text-slate-400">{conceptMeta[concept].short}</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Prototype</span></div><div className="max-h-[32rem] overflow-hidden"><ConceptCanvas concept={concept} screen={screen} onAction={onAction} /></div></div>;
}

export function DesignStudio({ initialConcept = "baseline", initialScreen = "admin-dashboard" }: { initialConcept?: ConceptId; initialScreen?: ScreenId }) {
  const router = useRouter();
  const [concept, setConcept] = useState<ConceptId>(initialConcept);
  const [screenId, setScreenId] = useState<ScreenId>(initialScreen);
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [compare, setCompare] = useState(initialConcept === "baseline");
  const [focus, setFocus] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const connected = isFirebaseConfigured();
  const [authReady, setAuthReady] = useState(!connected);
  const [signedIn, setSignedIn] = useState(!connected);

  useEffect(() => {
    if (!connected) return;
    const { auth } = getFirebaseServices();
    return onAuthStateChanged(auth, (user) => {
      setSignedIn(Boolean(user));
      setAuthReady(true);
    });
  }, [connected]);

  if (connected && (!authReady || !signedIn)) {
    return <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm"><p className="text-xs font-black uppercase tracking-[0.2em] text-slate-500">Owner design review</p><h1 className="mt-3 text-2xl font-black text-ink">Sign in to view the concepts</h1><p className="mt-3 text-sm leading-6 text-slate-600">The connected preview uses the normal local authentication boundary. No prototype screen is available to an unauthenticated session.</p><Link className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-ink px-4 text-sm font-bold text-white" href="/sign-in">Open sign-in</Link></div>;
  }
  const screen = screens.find((item) => item.id === screenId) ?? screens[0]!;
  const frameClass = viewport === "mobile" ? "max-w-[390px]" : viewport === "tablet" ? "max-w-[768px]" : "max-w-none";
  const previewConcepts = compare ? (conceptIds.filter((id) => id !== "baseline") as ConceptId[]) : [concept];
  const routeFor = (nextConcept: ConceptId, nextScreen = screenId) => `/design-studio/${nextConcept}/${nextScreen}`;
  const chooseConcept = (nextConcept: ConceptId) => { setConcept(nextConcept); setCompare(false); router.push(routeFor(nextConcept)); };
  const chooseScreen = (nextScreen: ScreenId) => { setScreenId(nextScreen); router.push(routeFor(concept, nextScreen)); };
  const prototypeNotice = () => setNotice("Prototype interaction only. Use the connected workflow link below for authoritative operations.");
  const connectedLink = screen.connectedRoute;
  const meta = conceptMeta[concept];

  return <div className={cn("space-y-6", focus && "fixed inset-0 z-50 overflow-y-auto bg-slate-950 p-3 sm:p-6")}>
    <header className={cn("border-b border-slate-200 bg-white px-4 py-5 sm:px-6", focus && "rounded-2xl")}><div className="mx-auto flex max-w-[1500px] flex-wrap items-start justify-between gap-5"><div><div className="flex flex-wrap items-center gap-2"><Sparkles className="size-5 text-[#c56f52]" /><p className="text-xs font-black uppercase tracking-[0.2em] text-slate-500">Owner design review</p><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-amber-800">Synthetic prototype</span></div><h1 className="mt-2 text-3xl font-black tracking-tight text-ink sm:text-4xl">One system, three ministry rhythms.</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Compare the approved visual directions and the unified Griggs Kids system using the same synthetic records. Prototype controls are intentionally non-authoritative; authentication, permissions, and safeguarding remain in the connected application.</p></div><div className="flex flex-wrap gap-2"><Link className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-ink hover:bg-slate-50" href="/dashboard"><Home className="size-4" /> Baseline app</Link><button className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-ink px-3 text-sm font-bold text-white" onClick={() => setFocus((value) => !value)} type="button">{focus ? "Exit focus" : "Focus preview"}</button></div></div></header>
    <div className="mx-auto grid max-w-[1500px] gap-6 px-4 sm:px-6 xl:grid-cols-[17rem_minmax(0,1fr)]"><aside className={cn("space-y-5", focus && "hidden")}><div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center justify-between"><h2 className="font-black text-ink">Concepts</h2><span className="text-xs font-bold text-slate-400">{conceptIds.length}</span></div><div className="mt-3 space-y-1">{conceptLinks.map((item) => <button className={cn("flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition", concept === item.id && !compare ? "bg-slate-900 text-white" : "hover:bg-slate-50")} key={item.id} onClick={() => chooseConcept(item.id)} type="button"><span className="mt-1 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.accent }} /><span><span className="block text-sm font-black">{item.label}</span><span className={cn("mt-0.5 block text-xs leading-5", concept === item.id && !compare ? "text-white/70" : "text-slate-500")}>{item.short}</span></span></button>)}</div><button className={cn("mt-3 flex w-full items-center gap-2 rounded-xl border border-dashed px-3 py-3 text-left text-sm font-bold", compare ? "border-slate-900 bg-slate-50 text-ink" : "border-slate-300 text-slate-600 hover:bg-slate-50")} onClick={() => setCompare(true)} type="button"><LayoutGrid className="size-4" /> Compare approved concepts</button></div><div className="rounded-2xl border border-slate-200 bg-white p-4"><h2 className="font-black text-ink">Screen</h2><div className="mt-3 space-y-1">{screens.map((item) => <button className={cn("flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-semibold", screenId === item.id ? "bg-slate-100 text-ink" : "text-slate-600 hover:bg-slate-50")} key={item.id} onClick={() => chooseScreen(item.id)} type="button"><span>{item.label}</span>{screenId === item.id ? <Check className="size-4" /> : null}</button>)}</div></div><div className="rounded-2xl bg-ink p-4 text-white"><p className="text-xs font-black uppercase tracking-[0.16em] text-sun">Design principles</p><p className="mt-3 text-sm leading-6 text-white/75">The unified system carries companion warmth into family work, desk clarity into operations, and gathering-place character into community. Safety states, environment indicators, and connected authorization stay shared.</p></div></aside><main className="min-w-0"><div className={cn("mb-4 flex flex-wrap items-center justify-between gap-3", focus && "text-white")}><div><p className="text-xs font-black uppercase tracking-[0.16em] opacity-60">{screen.label}</p><p className="mt-1 text-sm opacity-70">{compare ? "Side-by-side concept comparison" : meta.philosophy}</p></div><div className="flex flex-wrap items-center gap-2"><div className={cn("flex rounded-xl border p-1", focus ? "border-white/20 bg-white/10" : "border-slate-200 bg-white")}><span className="sr-only">Preview viewport</span>{(["desktop", "tablet", "mobile"] as Viewport[]).map((item) => <button className={cn("rounded-lg px-3 py-1.5 text-xs font-bold capitalize", viewport === item && (focus ? "bg-white text-ink" : "bg-ink text-white"))} key={item} onClick={() => setViewport(item)} type="button">{item}</button>)}</div>{!compare ? <Link className={cn("inline-flex min-h-9 items-center gap-2 rounded-xl border px-3 text-xs font-bold", focus ? "border-white/20 text-white" : "border-slate-200 bg-white text-ink")} href={connectedLink}>Open connected workflow <ArrowUpRight className="size-3.5" /></Link> : null}</div></div><div className={cn("mx-auto transition-all", frameClass)}>{compare ? <div className="grid gap-5 md:grid-cols-2">{previewConcepts.map((item) => <ConceptCard concept={item} key={item} screen={screen} onAction={prototypeNotice} />)}</div> : <ConceptCanvas concept={concept} screen={screen} onAction={prototypeNotice} />}</div>{notice ? <div aria-live="polite" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950"><span>{notice}</span><button className="font-bold underline" onClick={() => setNotice(null)} type="button">Dismiss</button></div> : null}</main></div>
  </div>;
}
