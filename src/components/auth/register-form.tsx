"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { createUserWithEmailAndPassword, sendEmailVerification, updateProfile } from "firebase/auth";
import { CheckCircle2, LockKeyhole, Mail, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { getFirebaseServices, isFirebaseConfigured } from "@/lib/firebase/client";

const schema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name.").max(120),
    email: z.email("Enter a valid email address."),
    password: z.string().min(12, "Use at least 12 characters."),
    confirmPassword: z.string()
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"]
  });

type FormValues = z.infer<typeof schema>;

export function RegisterForm() {
  const configured = isFirebaseConfigured();
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  async function submit(values: FormValues) {
    setFormError(null);
    try {
      const { auth } = getFirebaseServices();
      const credential = await createUserWithEmailAndPassword(auth, values.email, values.password);
      await updateProfile(credential.user, { displayName: values.name });
      await sendEmailVerification(credential.user);
      await auth.signOut();
      setSent(true);
    } catch {
      setFormError("We could not create that account. The address may already be registered.");
    }
  }

  if (sent) {
    return (
      <div className="rounded-3xl border border-emerald-200 bg-emerald-50 p-6">
        <CheckCircle2 aria-hidden="true" className="mb-4 size-7 text-emerald-700" />
        <h2 className="text-xl font-extrabold text-emerald-900">Check your email</h2>
        <p className="mt-3 leading-7 text-emerald-800">Verify your email, then sign in to select the organization and submit household details for administrative review.</p>
        <Button asChild className="mt-5" variant="secondary"><Link href="/sign-in">Return to sign in</Link></Button>
      </div>
    );
  }

  const fields = [
    ["name", "Full legal name", "text", "name", UserRound],
    ["email", "Email address", "email", "email", Mail],
    ["password", "Password", "password", "new-password", LockKeyhole],
    ["confirmPassword", "Confirm password", "password", "new-password", LockKeyhole]
  ] as const;

  return (
    <form className="space-y-5" onSubmit={handleSubmit(submit)}>
      {!configured ? <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">Firebase is not connected; account creation is disabled in this preview.</div> : null}
      {formError ? <div className="rounded-2xl bg-red-50 p-4 text-sm text-red-700" role="alert">{formError}</div> : null}
      {fields.map(([name, label, type, autoComplete, Icon]) => (
        <div key={name}>
          <label className="mb-2 block text-sm font-bold" htmlFor={name}>{label}</label>
          <div className="relative">
            <Icon aria-hidden="true" className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" />
            <input
              autoComplete={autoComplete}
              className="min-h-12 w-full rounded-xl border border-slate-200 bg-white pl-12 pr-4 outline-none focus:border-ocean-500 focus:ring-4 focus:ring-ocean-100"
              id={name}
              type={type}
              {...register(name)}
            />
          </div>
          {errors[name] ? <p className="mt-2 text-sm text-red-600">{errors[name]?.message}</p> : null}
        </div>
      ))}
      <p className="text-sm leading-6 text-slate-500">Creating an account does not grant access to any household or child record. A ministry administrator must approve the request.</p>
      <Button className="w-full" disabled={!configured || isSubmitting} size="lg" type="submit">{isSubmitting ? "Creating account…" : "Create account"}</Button>
      <p className="text-center text-sm text-slate-600">Already have an account? <Link className="font-bold text-ocean-700 hover:underline" href="/sign-in">Sign in</Link></p>
    </form>
  );
}
