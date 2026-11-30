import type { Metadata } from "next";

import { LiveDashboard } from "@/components/dashboard/live-dashboard";

export const metadata: Metadata = { title: "Operations overview" };

export default function DashboardPage() {
  return <LiveDashboard />;
}
