import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { SessionBoundary } from "@/components/layout/session-boundary";

export default function PortalLayout({ children }: { children: ReactNode }) {
  return <SessionBoundary><AppShell>{children}</AppShell></SessionBoundary>;
}
