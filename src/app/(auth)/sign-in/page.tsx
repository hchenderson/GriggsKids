import type { Metadata } from "next";

import { AuthFrame } from "@/components/auth/auth-frame";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return <AuthFrame title="Welcome back" description="Sign in to your authorized ministry workspace."><SignInForm /></AuthFrame>;
}
