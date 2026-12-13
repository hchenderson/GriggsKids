import Link from "next/link";
import type { ReactNode } from "react";

import { LogoMark } from "@/components/ui/logo-mark";

export function AuthFrame({
  children,
  title,
  description,
  wide = false
}: {
  children: ReactNode;
  title: string;
  description: string;
  wide?: boolean;
}) {
  return (
    <main className="gk-auth-frame grid min-h-dvh bg-white lg:grid-cols-[minmax(0,1.1fr)_minmax(30rem,0.9fr)]" id="main-content">
      <section className="gk-auth-editorial relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -left-24 top-1/3 size-96 rounded-full bg-ocean-500/20" />
        <div className="absolute -right-24 -top-24 size-80 rounded-full bg-coral-500/20" />
        <Link className="relative flex items-center gap-3" href="/dashboard">
          <LogoMark className="bg-white text-ink" />
          <span className="text-lg font-extrabold">Griggs Kids</span>
        </Link>
        <div className="relative max-w-xl">
          <p className="mb-4 text-sm font-bold uppercase tracking-[0.18em] text-sun">Children first</p>
          <h2 className="text-balance text-5xl font-extrabold leading-tight tracking-tight">
            Safe handoffs. Clear classrooms. Connected families.
          </h2>
          <p className="mt-6 max-w-lg text-lg leading-8 text-slate-300">
            One private ministry workspace designed around child safeguarding and calm Sunday operations.
          </p>
        </div>
        <p className="relative text-sm text-slate-400">Authorized ministry use only</p>
      </section>
      <section className="gk-auth-panel flex items-center justify-center bg-canvas px-4 py-10 sm:px-8">
        <div className={wide ? "w-full max-w-3xl" : "w-full max-w-md"}>
          <Link className="mb-10 flex items-center gap-3 lg:hidden" href="/dashboard">
            <LogoMark />
            <span className="text-lg font-extrabold">Griggs Kids</span>
          </Link>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">{title}</h1>
          <p className="mt-3 leading-7 text-slate-600">{description}</p>
          <div className="mt-8">{children}</div>
        </div>
      </section>
    </main>
  );
}
