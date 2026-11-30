"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import {
  getConfiguredOrganizationId,
  getFirebaseServices,
  isFirebaseConfigured
} from "@/lib/firebase/client";
import { submitParentRegistrationCommand } from "@/lib/firebase/commands";
import { useState } from "react";

const childSchema = z.object({
  legalName: z.string().trim().min(2, "Enter the child’s legal name.").max(120),
  preferredName: z.string().trim().min(1, "Enter the name used in class.").max(80),
  dateOfBirth: z.string().date("Enter a valid birth date."),
  grade: z.string().trim().max(30)
});

const schema = z
  .object({
    organizationId: z.string().trim().min(3, "Enter the organization code.").max(128),
    legalName: z.string().trim().min(2, "Enter your legal name.").max(120),
    preferredName: z.string().trim().min(1, "Enter your preferred name.").max(80),
    phone: z.string().trim().min(7, "Enter a phone number.").max(30),
    householdKind: z.enum(["new", "existing"]),
    householdReference: z.string().trim().max(160),
    children: z.array(childSchema).min(1).max(12),
    informationAccurate: z.literal(true, { error: "Confirm that the information is accurate." }),
    policyAcknowledged: z.literal(true, { error: "Acknowledge the ministry policy." })
  })
  .refine(
    (values) => values.householdKind === "new" || values.householdReference.length >= 3,
    {
      path: ["householdReference"],
      message: "Describe the household so ministry staff can review the request."
    }
  );

type FormValues = z.input<typeof schema>;

const inputClass =
  "min-h-12 w-full rounded-xl border border-slate-200 bg-white px-4 outline-none focus:border-ocean-500 focus:ring-4 focus:ring-ocean-100";

export function ParentRegistrationForm() {
  const configured = isFirebaseConfigured();
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    control,
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting }
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      organizationId: getConfiguredOrganizationId() ?? "",
      legalName: "",
      preferredName: "",
      phone: "",
      householdKind: "new",
      householdReference: "",
      children: [{ legalName: "", preferredName: "", dateOfBirth: "", grade: "" }],
      informationAccurate: false as never,
      policyAcknowledged: false as never
    }
  });
  const { fields, append, remove } = useFieldArray({ control, name: "children" });
  const householdKind = watch("householdKind");

  async function submit(values: FormValues) {
    setFormError(null);
    const user = getFirebaseServices().auth.currentUser;
    if (!user?.emailVerified) {
      setFormError("Sign in with your verified email before submitting family information.");
      return;
    }
    try {
      await submitParentRegistrationCommand({
        organizationId: values.organizationId,
        guardian: {
          legalName: values.legalName,
          preferredName: values.preferredName,
          phone: values.phone
        },
        householdRequest:
          values.householdKind === "new"
            ? { kind: "new" }
            : { kind: "existing", householdReference: values.householdReference },
        children: values.children.map((child) => ({
          legalName: child.legalName,
          preferredName: child.preferredName,
          dateOfBirth: child.dateOfBirth,
          grade: child.grade || null
        })),
        attestations: { informationAccurate: true, policyAcknowledged: true }
      });
      setSubmitted(true);
    } catch {
      setFormError(
        "The request could not be submitted. Confirm the organization code and that no request is already under review."
      );
    }
  }

  if (submitted) {
    return (
      <div className="rounded-3xl border border-emerald-200 bg-emerald-50 p-6" role="status">
        <CheckCircle2 aria-hidden="true" className="mb-4 size-7 text-emerald-700" />
        <h2 className="text-xl font-extrabold text-emerald-900">Request submitted</h2>
        <p className="mt-3 leading-7 text-emerald-800">
          Ministry staff will review the household and each child relationship. No family record is
          available until that review is complete.
        </p>
        <Button asChild className="mt-5" variant="secondary">
          <Link href="/sign-in">Return to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <form className="space-y-8" onSubmit={handleSubmit(submit)}>
      {!configured ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
          Firebase is not connected; this genuine submission form is disabled in the synthetic preview.
        </div>
      ) : null}
      {formError ? (
        <div className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-700" role="alert">
          {formError}
        </div>
      ) : null}

      <fieldset className="grid gap-4 rounded-3xl border border-slate-200 bg-white p-5 sm:grid-cols-2 sm:p-6">
        <legend className="px-2 text-lg font-extrabold">Guardian and organization</legend>
        <Field label="Organization code" error={errors.organizationId?.message}>
          <input autoComplete="off" className={inputClass} {...register("organizationId")} />
        </Field>
        <Field label="Phone" error={errors.phone?.message}>
          <input autoComplete="tel" className={inputClass} type="tel" {...register("phone")} />
        </Field>
        <Field label="Legal name" error={errors.legalName?.message}>
          <input autoComplete="name" className={inputClass} {...register("legalName")} />
        </Field>
        <Field label="Preferred name" error={errors.preferredName?.message}>
          <input autoComplete="given-name" className={inputClass} {...register("preferredName")} />
        </Field>
      </fieldset>

      <fieldset className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
        <legend className="px-2 text-lg font-extrabold">Household request</legend>
        <p className="mb-4 text-sm leading-6 text-slate-600">
          Existing households are never shown or searched here. Staff reconcile your description privately.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-200 px-4">
            <input type="radio" value="new" {...register("householdKind")} /> Create a new household
          </label>
          <label className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-200 px-4">
            <input type="radio" value="existing" {...register("householdKind")} /> Request an existing household
          </label>
        </div>
        {householdKind === "existing" ? (
          <div className="mt-4">
            <Field label="Household reference for staff" error={errors.householdReference?.message}>
              <input
                className={inputClass}
                placeholder="Example: family name and how you are connected"
                {...register("householdReference")}
              />
            </Field>
          </div>
        ) : null}
      </fieldset>

      <fieldset className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
        <legend className="px-2 text-lg font-extrabold">Children to review</legend>
        {fields.map((field, index) => (
          <div className="rounded-2xl bg-slate-50 p-4" key={field.id}>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="font-extrabold">Child {index + 1}</h3>
              {fields.length > 1 ? (
                <Button aria-label={`Remove child ${index + 1}`} onClick={() => remove(index)} size="sm" type="button" variant="ghost">
                  <Trash2 aria-hidden="true" className="size-4" /> Remove
                </Button>
              ) : null}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Legal name" error={errors.children?.[index]?.legalName?.message}>
                <input className={inputClass} {...register(`children.${index}.legalName`)} />
              </Field>
              <Field label="Preferred name" error={errors.children?.[index]?.preferredName?.message}>
                <input className={inputClass} {...register(`children.${index}.preferredName`)} />
              </Field>
              <Field label="Date of birth" error={errors.children?.[index]?.dateOfBirth?.message}>
                <input className={inputClass} type="date" {...register(`children.${index}.dateOfBirth`)} />
              </Field>
              <Field label="School grade (optional)" error={errors.children?.[index]?.grade?.message}>
                <input className={inputClass} {...register(`children.${index}.grade`)} />
              </Field>
            </div>
          </div>
        ))}
        <Button
          disabled={fields.length >= 12}
          onClick={() => append({ legalName: "", preferredName: "", dateOfBirth: "", grade: "" })}
          type="button"
          variant="secondary"
        >
          <Plus aria-hidden="true" className="size-4" /> Add another child
        </Button>
      </fieldset>

      <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
        <CheckField error={errors.informationAccurate?.message}>
          <input type="checkbox" {...register("informationAccurate")} /> I confirm this information is accurate.
        </CheckField>
        <CheckField error={errors.policyAcknowledged?.message}>
          <input type="checkbox" {...register("policyAcknowledged")} /> I understand access is not granted until ministry staff review each relationship and permission.
        </CheckField>
      </div>

      <Button className="w-full" disabled={!configured || isSubmitting} size="lg" type="submit">
        {isSubmitting ? "Submitting securely…" : "Submit for administrative review"}
      </Button>
    </form>
  );
}

function Field({
  label,
  error,
  children
}: {
  label: string;
  error?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-sm font-bold text-ink">
      <span className="mb-2 block">{label}</span>
      {children}
      {error ? <span className="mt-2 block font-medium text-red-600">{error}</span> : null}
    </label>
  );
}

function CheckField({
  error,
  children
}: {
  error?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-sm font-semibold leading-6 text-slate-700">
      <span className="flex items-start gap-3">{children}</span>
      {error ? <span className="ml-7 mt-1 block text-red-600">{error}</span> : null}
    </label>
  );
}
