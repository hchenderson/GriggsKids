import type { Metadata } from "next";

import { AuthFrame } from "@/components/auth/auth-frame";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = { title: "Request access" };

export default function RegisterPage() {
  return <AuthFrame title="Request parent access" description="Create a verified account first. Household and child access are granted only after review."><RegisterForm /></AuthFrame>;
}
