import { Plus } from "lucide-react";
import type { Metadata } from "next";

import { CheckInConsole } from "@/components/dashboard/check-in-console";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Check-in" };

export default function CheckInPage() {
  return (
    <>
      <PageHeader
        actions={
          <Button variant="secondary">
            <Plus aria-hidden="true" className="size-4" /> Staff exception
          </Button>
        }
        description="Move families from arrival to confirmed physical handoff without exposing unrelated records."
        eyebrow="Live operations"
        title="Check-in"
      />
      <CheckInConsole />
    </>
  );
}
