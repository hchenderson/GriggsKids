import { Clock3, PhoneCall, RefreshCw, ShieldAlert } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LogoMark } from "@/components/ui/logo-mark";

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl items-center px-4 py-12" id="main-content">
      <Card className="w-full overflow-hidden">
        <div className="bg-ink p-6 text-white sm:p-8">
          <LogoMark className="mb-6 bg-white text-ink" />
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-sun">
            <ShieldAlert aria-hidden="true" className="size-5" /> Offline contingency
          </div>
          <h1 className="max-w-xl text-balance text-3xl font-extrabold tracking-tight sm:text-4xl">
            Live ministry records are unavailable.
          </h1>
          <p className="mt-4 max-w-xl leading-7 text-slate-300">
            Do not treat previously viewed information as authoritative. Follow the paper roster and
            two-person release procedure until a connection is restored.
          </p>
        </div>
        <div className="grid gap-4 p-6 sm:grid-cols-3 sm:p-8">
          {[
            [Clock3, "Mark the time", "Record arrivals, transfers, and releases on the paper log."],
            [PhoneCall, "Notify leadership", "Contact the designated ministry administrator immediately."],
            [RefreshCw, "Reconcile later", "An administrator must enter and review offline activity after recovery."]
          ].map(([Icon, title, body]) => {
            const ItemIcon = Icon as typeof Clock3;
            return (
              <section className="rounded-2xl bg-slate-50 p-4" key={title as string}>
                <ItemIcon aria-hidden="true" className="mb-3 size-5 text-ocean-600" />
                <h2 className="font-bold text-ink">{title as string}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">{body as string}</p>
              </section>
            );
          })}
        </div>
        <div className="border-t border-slate-100 p-6 sm:px-8">
          <Button asChild>
            <Link href="/dashboard">Try to reconnect</Link>
          </Button>
        </div>
      </Card>
    </main>
  );
}
