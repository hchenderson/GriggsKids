import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { PickupPassCenter } from "@/components/pickup/pickup-pass-center";
import { StaffCheckoutCenter } from "@/components/pickup/staff-checkout-center";

export const metadata: Metadata = { title: "Pickup pass" };

export default function PickupPage() {
  return (
    <>
      <PageHeader
        description="Issue child-scoped passes, replace a lost credential, and keep release decisions tied to current authorization."
        eyebrow="Family safety"
        title="Pickup pass"
      />
      <PickupPassCenter />
      <StaffCheckoutCenter />
    </>
  );
}
