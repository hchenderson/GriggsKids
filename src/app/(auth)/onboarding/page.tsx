import type { Metadata } from "next";

import { AuthFrame } from "@/components/auth/auth-frame";
import { ParentRegistrationForm } from "@/components/auth/parent-registration-form";
import { StaffInvitationAcceptance } from "@/components/auth/staff-invitation-acceptance";

export const metadata: Metadata = { title: "Family registration" };

export default function OnboardingPage() {
  return (
    <AuthFrame
      description="After email verification, submit the household and child relationships that ministry staff should review."
      title="Complete family registration"
      wide
    >
      <StaffInvitationAcceptance />
      <ParentRegistrationForm />
    </AuthFrame>
  );
}
