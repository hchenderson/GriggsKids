"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import type { FeatureKey } from "@griggs-kids/domain";
import { signOut } from "firebase/auth";
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  FileClock,
  FileWarning,
  HeartHandshake,
  Home,
  KeyRound,
  LogOut,
  Menu,
  MessageSquareWarning,
  MessageSquareText,
  ScanLine,
  ShieldAlert,
  Users,
  UsersRound,
  X,
  type LucideIcon
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { LogoMark } from "@/components/ui/logo-mark";
import { demoOrganization } from "@/lib/demo-data";
import { getFirebaseServices, isFirebaseConfigured } from "@/lib/firebase/client";
import { cn } from "@/lib/utils";

type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  feature?: FeatureKey;
};

const navigation: NavItem[] = [
  { label: "Overview", href: "/dashboard", icon: Home },
  { label: "Check-in", href: "/check-in", icon: ScanLine, feature: "check_in" },
  { label: "Pickup pass", href: "/pickup", icon: KeyRound, feature: "check_in" },
  { label: "Classrooms", href: "/classrooms", icon: UsersRound, feature: "classrooms" },
  {
    label: "Parent assistance",
    href: "/classrooms/assistance",
    icon: MessageSquareWarning,
    feature: "classrooms"
  },
  {
    label: "Incident reporting",
    href: "/classrooms/incidents",
    icon: FileWarning,
    feature: "classrooms"
  },
  { label: "Emergency mode", href: "/emergency", icon: ShieldAlert, feature: "emergency" },
  { label: "Families", href: "/families", icon: Users, feature: "families" },
  { label: "Volunteers", href: "/volunteers", icon: HeartHandshake, feature: "volunteers" },
  { label: "Community", href: "/community", icon: MessageSquareText, feature: "community" },
  { label: "Calendar", href: "/calendar", icon: CalendarDays, feature: "calendar" },
  { label: "Reports", href: "/reports", icon: ClipboardCheck, feature: "reporting" },
  {
    label: "Attendance review",
    href: "/attendance/corrections",
    icon: FileClock,
    feature: "reporting"
  }
];

function isNavigationItemActive(pathname: string, href: string): boolean {
  if (pathname !== href && !pathname.startsWith(`${href}/`)) return false;
  return !navigation.some(
    (candidate) =>
      candidate.href !== href &&
      candidate.href.startsWith(`${href}/`) &&
      (pathname === candidate.href || pathname.startsWith(`${candidate.href}/`))
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Primary" className="space-y-1">
      {navigation
        .filter((item) => !item.feature || demoOrganization.features[item.feature])
        .map((item) => {
          const active = isNavigationItemActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition",
                active
                  ? "bg-ocean-50 text-ocean-700"
                  : "text-slate-600 hover:bg-slate-50 hover:text-ink"
              )}
              href={item.href}
              key={item.href}
              {...(onNavigate ? { onClick: onNavigate } : {})}
            >
              <Icon aria-hidden="true" className="size-5" strokeWidth={active ? 2.4 : 2} />
              {item.label}
            </Link>
          );
        })}
    </nav>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <>
      <Link
        className="mb-8 flex items-center gap-3"
        href="/dashboard"
        {...(onNavigate ? { onClick: onNavigate } : {})}
      >
        <LogoMark />
        <span>
          <span className="block text-base font-extrabold tracking-tight text-ink">
            {demoOrganization.branding.displayName}
          </span>
          <span className="block text-xs font-medium text-slate-500">Ministry operations</span>
        </span>
      </Link>
      <NavLinks {...(onNavigate ? { onNavigate } : {})} />
      <div className="mt-auto rounded-2xl bg-ink p-4 text-white">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold">
          <ShieldAlert aria-hidden="true" className="size-4 text-sun" />
          Emergency tools
        </div>
        <p className="mb-4 text-xs leading-5 text-slate-300">
          Live rosters, headcounts, and reconciliation.
        </p>
        <Button asChild className="w-full bg-white text-ink hover:bg-slate-100" size="sm">
          <Link href="/emergency" {...(onNavigate ? { onClick: onNavigate } : {})}>Open emergency mode</Link>
        </Button>
      </div>
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const connected = isFirebaseConfigured();
  const liveRoutes = ["/pickup", "/classrooms", "/families/registrations", "/classrooms/assistance", "/classrooms/incidents", "/emergency", "/attendance/corrections"];
  const unfinished = connected && !liveRoutes.includes(pathname);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  async function endSession() {
    setSessionError(null);
    try {
      if (isFirebaseConfigured()) await signOut(getFirebaseServices().auth);
      // A full navigation discards every mounted module's in-memory private state.
      window.location.replace("/sign-in");
    } catch {
      setSessionError("Sign-out did not complete. Keep this device with you and try again.");
    }
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside aria-label="Ministry navigation" className="sticky top-0 z-30 hidden h-dvh w-64 flex-col overflow-y-auto border-r border-slate-200 bg-white px-4 py-5 lg:flex">
        <SidebarContent />
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/90 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <Dialog.Root onOpenChange={setMobileOpen} open={mobileOpen}>
              <Dialog.Trigger asChild>
                <Button aria-label="Open navigation" className="lg:hidden" size="icon" variant="ghost">
                  <Menu aria-hidden="true" className="size-5" />
                </Button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/45 lg:hidden" />
                <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex w-[min(20rem,88vw)] flex-col bg-white px-4 py-5 shadow-2xl outline-none lg:hidden">
                  <Dialog.Title className="sr-only">Ministry navigation</Dialog.Title>
                  <Dialog.Description className="sr-only">
                    Navigate to ministry operations and emergency tools.
                  </Dialog.Description>
                  <Dialog.Close asChild>
                    <Button aria-label="Close navigation" className="absolute right-3 top-3" size="icon" variant="ghost">
                      <X aria-hidden="true" className="size-5" />
                    </Button>
                  </Dialog.Close>
                  <SidebarContent onNavigate={() => setMobileOpen(false)} />
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <Button className="max-w-[15rem]" variant="ghost">
                  <span className="truncate">{demoOrganization.branding.displayName}</span>
                  <ChevronDown aria-hidden="true" className="size-4" />
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="start"
                  className="z-50 min-w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-soft"
                  sideOffset={8}
                >
                  <DropdownMenu.Label className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Organizations
                  </DropdownMenu.Label>
                  <DropdownMenu.Item className="flex cursor-default items-center gap-3 rounded-xl bg-ocean-50 px-3 py-3 text-sm font-semibold text-ocean-700 outline-none">
                    <CheckCircle2 aria-hidden="true" className="size-4" />
                    {demoOrganization.name}
                  </DropdownMenu.Item>
                  <DropdownMenu.Separator className="my-2 h-px bg-slate-100" />
                  <DropdownMenu.Item className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 outline-none hover:bg-slate-50 focus:bg-slate-50">
                    Manage organizations
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>

          <div className="flex items-center gap-1.5">
            <Button aria-label={connected ? "Notifications not yet available" : "Notifications, 3 unread"} disabled={connected} size="icon" variant="ghost">
              <span className="relative">
                <Bell aria-hidden="true" className="size-5" />
                {!connected ? <span className="absolute -right-1 -top-1 size-2.5 rounded-full border-2 border-white bg-coral-500" /> : null}
              </span>
            </Button>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <Button aria-label={isFirebaseConfigured() ? "Your account menu" : "Demo Admin account menu"} className="pl-2" variant="ghost">
                  <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-ocean-100 text-xs font-extrabold text-ocean-700">
                    <UsersRound aria-hidden="true" className="size-4" />
                  </span>
                  <span className="hidden sm:inline">{isFirebaseConfigured() ? "Your account" : "Demo Admin"}</span>
                  <ChevronDown aria-hidden="true" className="size-4" />
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  className="z-50 min-w-56 rounded-2xl border border-slate-200 bg-white p-2 shadow-soft"
                  sideOffset={8}
                >
                  <DropdownMenu.Label className="px-3 py-2 text-xs text-slate-500">
                    {isFirebaseConfigured() ? "Organization account" : "Ministry administrator · Demo"}
                  </DropdownMenu.Label>
                  <DropdownMenu.Separator className="my-2 h-px bg-slate-100" />
                  <DropdownMenu.Item onSelect={() => { void endSession(); }} className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 outline-none hover:bg-slate-50 focus:bg-slate-50">
                    <LogOut aria-hidden="true" className="size-4" /> Sign out
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        </header>
        <main
          id="main-content"
          className="mx-auto w-full max-w-[1500px] p-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:p-6 sm:pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:p-8"
        >
          {sessionError ? <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-800">{sessionError}</p> : null}
          {unfinished ? (
            <section aria-labelledby="integration-status" className="max-w-2xl space-y-4 border-y border-slate-200 py-8">
              <h1 id="integration-status" className="text-2xl font-bold">Staging integration in progress</h1>
              <p>This module is not connected to authoritative operations yet. Demonstration controls are unavailable here; no check-in, arrival, checkout, notification, or printing action has been completed.</p>
              <p className="text-slate-600">Existing connected workflows require an approved synthetic account and current permissions. Staging is not authorized for live ministry use.</p>
              <div className="flex flex-wrap gap-3">
                <Button asChild variant="secondary"><Link href="/pickup">Pickup passes</Link></Button>
                <Button asChild variant="secondary"><Link href="/families/registrations">Registration review</Link></Button>
                <Button asChild variant="secondary"><Link href="/sign-in">Sign in</Link></Button>
              </div>
            </section>
          ) : children}
        </main>
      </div>

      <nav
        aria-label="Quick actions"
        className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 grid grid-cols-4 rounded-2xl border border-slate-200 bg-white/95 p-1.5 shadow-soft backdrop-blur lg:hidden"
      >
        {navigation.slice(0, 4).map((item) => {
          const active = isNavigationItemActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition",
                active
                  ? "bg-ocean-50 text-ocean-700"
                  : "text-slate-600 hover:bg-slate-50 hover:text-ink"
              )}
              href={item.href}
              key={item.href}
            >
              <Icon aria-hidden="true" className="size-5" strokeWidth={active ? 2.4 : 2} />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
