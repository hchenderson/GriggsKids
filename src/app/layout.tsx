import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { PwaRegister } from "@/components/pwa-register";

import "./globals.css";

export const metadata: Metadata = {
  applicationName: "Griggs Kids",
  title: {
    default: "Griggs Kids",
    template: "%s · Griggs Kids"
  },
  description: "Secure children's ministry check-in, classroom, family, and volunteer operations.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Griggs Kids"
  },
  robots: {
    index: false,
    follow: false
  }
};

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#15263B",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html data-scroll-behavior="smooth" lang="en">
      <body>
        <a
          className="fixed left-3 top-3 z-[100] -translate-y-24 rounded-lg bg-ink px-4 py-2 font-semibold text-white focus:translate-y-0"
          href="#main-content"
        >
          Skip to main content
        </a>
        {process.env.NEXT_PUBLIC_APP_ENV === "staging" ? (
          <aside aria-label="Environment notice" className="relative z-40 border-b border-amber-300 bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-950">
            Staging · Synthetic records only · Not authorized for live ministry operations
          </aside>
        ) : null}
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
