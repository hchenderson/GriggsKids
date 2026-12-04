type Environment = Record<string, string | undefined>;

/** Fail closed for connected deployments; an explicitly offline preview needs no keys. */
export function validateFirebaseEnvironment(env: Environment): void {
  const stage = env.NEXT_PUBLIC_APP_ENV ?? "preview";
  if (!["preview", "development", "test", "staging", "production"].includes(stage)) {
    throw new Error("Unknown application environment.");
  }
  const project = env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const emulators = env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";
  const deployed = stage === "staging" || stage === "production";
  if (emulators && (deployed || !project?.startsWith("demo-"))) {
    throw new Error("Emulators require a demo-only project and a local environment.");
  }
  if (!deployed) return;
  const required = [
    "NEXT_PUBLIC_FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
    "NEXT_PUBLIC_FIREBASE_PROJECT_ID", "NEXT_PUBLIC_FIREBASE_APP_ID",
    "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET", "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
    "NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY", "NEXT_PUBLIC_DEFAULT_ORGANIZATION_ID"
  ];
  if (required.some((key) => !env[key]?.trim())) {
    throw new Error("Connected deployment is missing required Firebase or App Check configuration.");
  }
  if (project?.startsWith("demo-") || project?.includes("production") && stage === "staging") {
    throw new Error("Deployment environment and Firebase project do not match.");
  }
  if (stage === "production" && (project === "griggskids-abe36" || project?.includes("staging"))) {
    throw new Error("A staging project cannot be used in production.");
  }
  if (!env.NEXT_PUBLIC_FIREBASE_APP_ID?.startsWith(`1:${env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID}:web:`)) {
    throw new Error("Firebase app and messaging sender do not match.");
  }
}
