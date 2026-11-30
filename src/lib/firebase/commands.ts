import type { ReviewRegistrationInput } from "@griggs-kids/domain";
import { httpsCallable } from "firebase/functions";

import { getFirebaseServices } from "./client";

export type ParentRegistrationInput = {
  organizationId: string;
  guardian: {
    legalName: string;
    preferredName: string;
    phone: string;
  };
  householdRequest:
    | { kind: "new" }
    | { kind: "existing"; householdReference: string };
  children: Array<{
    legalName: string;
    preferredName: string;
    dateOfBirth: string;
    grade: string | null;
  }>;
  attestations: {
    informationAccurate: true;
    policyAcknowledged: true;
  };
};

export async function submitParentRegistrationCommand(
  input: ParentRegistrationInput
): Promise<{ status: "submitted" }> {
  const { functions } = getFirebaseServices();
  const callable = httpsCallable<ParentRegistrationInput, { status: "submitted" }>(
    functions,
    "submitParentRegistration"
  );
  return (await callable(input)).data;
}

export async function reviewParentRegistrationCommand(
  input: ReviewRegistrationInput
): Promise<{ status: "approved" | "rejected"; alreadyReviewed: boolean; householdId?: string }> {
  const { functions } = getFirebaseServices();
  const callable = httpsCallable<
    ReviewRegistrationInput,
    {
      status: "approved" | "rejected";
      alreadyReviewed: boolean;
      householdId?: string;
    }
  >(functions, "reviewParentRegistration");
  return (await callable(input)).data;
}
