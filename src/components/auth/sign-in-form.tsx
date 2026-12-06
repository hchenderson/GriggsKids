"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  GoogleAuthProvider,
  OAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup
} from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { Apple, Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import {
  getConfiguredOrganizationId,
  getFirebaseServices,
  isFirebaseConfigured
} from "@/lib/firebase/client";

const schema = z.object({
  email: z.email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters.")
});

type FormValues = z.infer<typeof schema>;

export function SignInForm() {
  const router = useRouter();
  const configured = isFirebaseConfigured();
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting }
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  async function continueAfterSignIn() {
    const organizationId = getConfiguredOrganizationId();
    const { auth, db } = getFirebaseServices();
    if (!organizationId || !auth.currentUser) {
      router.push("/onboarding");
      return;
    }
    try {
      const membership = await getDoc(
        doc(db, "organizations", organizationId, "members", auth.currentUser.uid)
      );
      router.push(membership.exists() && membership.get("status") === "active" ? "/dashboard" : "/onboarding");
    } catch {
      // Pending applicants cannot read membership records. That denial safely routes to onboarding.
      router.push("/onboarding");
    }
  }

  async function submit(values: FormValues) {
    setFormError(null);
    try {
      const { auth } = getFirebaseServices();
      const credential = await signInWithEmailAndPassword(auth, values.email, values.password);
      if (!credential.user.emailVerified) {
        await auth.signOut();
        setFormError("Verify your email before signing in.");
        return;
      }
      await continueAfterSignIn();
    } catch {
      setFormError("We could not sign you in. Check your details or reset your password.");
    }
  }

  async function signInWith(provider: "google" | "apple") {
    setFormError(null);
    try {
      const { auth } = getFirebaseServices();
      const authProvider = provider === "google" ? new GoogleAuthProvider() : new OAuthProvider("apple.com");
      const credential = await signInWithPopup(auth, authProvider);
      if (!credential.user.emailVerified) {
        await auth.signOut();
        setFormError("Verify your provider email before continuing.");
        return;
      }
      await continueAfterSignIn();
    } catch {
      setFormError(`${provider === "google" ? "Google" : "Apple"} sign-in was not completed.`);
    }
  }

  async function resetPassword() {
    const email = getValues("email");
    if (!z.email().safeParse(email).success) {
      setFormError("Enter your email address first, then choose reset password.");
      return;
    }
    try {
      const { auth } = getFirebaseServices();
      await sendPasswordResetEmail(auth, email);
      setMessage("If the address has an account, a password reset email is on its way.");
      setFormError(null);
    } catch {
      setMessage("If the address has an account, a password reset email is on its way.");
    }
  }

  // Keep the native fallback non-sensitive if client hydration is delayed or
  // unavailable. React still owns the normal submission, while a browser
  // fallback must never put a password in the URL query string.
  return (
    <form className="space-y-5" method="post" onSubmit={handleSubmit(submit)}>
      {!configured ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
          Firebase is not connected in this workspace. Authentication controls are shown for preview only.
        </div>
      ) : null}
      {formError ? <div className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-700" role="alert">{formError}</div> : null}
      {message ? <div className="rounded-2xl bg-emerald-50 p-4 text-sm font-medium text-emerald-700" role="status">{message}</div> : null}
      <div>
        <label className="mb-2 block text-sm font-bold text-ink" htmlFor="email">Email address</label>
        <div className="relative">
          <Mail aria-hidden="true" className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" />
          <input
            autoComplete="email"
            className="min-h-12 w-full rounded-xl border border-slate-200 bg-white pl-12 pr-4 outline-none focus:border-ocean-500 focus:ring-4 focus:ring-ocean-100"
            id="email"
            type="email"
            {...register("email")}
          />
        </div>
        {errors.email ? <p className="mt-2 text-sm text-red-600">{errors.email.message}</p> : null}
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <label className="text-sm font-bold text-ink" htmlFor="password">Password</label>
          <button className="text-sm font-bold text-ocean-700 hover:underline" disabled={!configured} onClick={resetPassword} type="button">Reset password</button>
        </div>
        <div className="relative">
          <LockKeyhole aria-hidden="true" className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" />
          <input
            autoComplete="current-password"
            className="min-h-12 w-full rounded-xl border border-slate-200 bg-white pl-12 pr-12 outline-none focus:border-ocean-500 focus:ring-4 focus:ring-ocean-100"
            id="password"
            type={showPassword ? "text" : "password"}
            {...register("password")}
          />
          <button
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-slate-500 hover:bg-slate-50"
            onClick={() => setShowPassword((visible) => !visible)}
            type="button"
          >
            {showPassword ? <EyeOff aria-hidden="true" className="size-5" /> : <Eye aria-hidden="true" className="size-5" />}
          </button>
        </div>
        {errors.password ? <p className="mt-2 text-sm text-red-600">{errors.password.message}</p> : null}
      </div>
      <Button className="w-full" disabled={!configured || isSubmitting} size="lg" type="submit">
        {isSubmitting ? "Signing in…" : "Sign in securely"}
      </Button>
      <div className="flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-slate-600"><span className="h-px flex-1 bg-slate-200" />Or continue with<span className="h-px flex-1 bg-slate-200" /></div>
      <div className="grid grid-cols-2 gap-3">
        <Button disabled={!configured} onClick={() => signInWith("google")} type="button" variant="secondary">G Google</Button>
        <Button disabled title="Apple sign-in is not configured" type="button" variant="secondary"><Apple aria-hidden="true" className="size-4" /> Apple (unavailable)</Button>
      </div>
      <p className="text-center text-sm text-slate-600">New parent or guardian? <Link className="font-bold text-ocean-700 hover:underline" href="/register">Request access</Link></p>
      {!configured && process.env.NODE_ENV !== "production" ? (
        <Button asChild className="w-full" variant="ghost"><Link href="/dashboard">Open synthetic preview</Link></Button>
      ) : null}
    </form>
  );
}
