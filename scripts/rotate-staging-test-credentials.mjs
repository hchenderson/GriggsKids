import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { chmod, lstat, open, readFile, rename, unlink } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createStagingOperator } from "./staging-operator.mjs";
import { accounts, organizationId, seedVersion, stagingProject, validateStagingTarget } from "./staging-fixtures.mjs";

async function main() {
const args = process.argv.slice(2);
const project = args.find((argument) => argument.startsWith("--project="))?.slice("--project=".length);
if (project !== stagingProject || !args.includes("--confirm")) {
  throw new Error(`Credential rotation requires --project=${stagingProject} --confirm.`);
}
validateStagingTarget(project);

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const accessPath = resolve(root, "staging-access.local");
const info = await lstat(accessPath);
if (!info.isFile() || info.isSymbolicLink() || (info.mode & 0o777) !== 0o600 || info.uid !== process.getuid()) {
  throw new Error("Refusing to rotate credentials in an unsafe access manifest.");
}
const access = JSON.parse(await readFile(accessPath, "utf8"));
if (access.project !== project || access.organizationId !== organizationId || access.seedVersion !== seedVersion ||
    access.accounts.length !== accounts.length || !accounts.every((account) => access.accounts.some((saved) => saved.uid === account.uid && saved.email === account.email))) {
  throw new Error("Access manifest is not the expected synthetic staging manifest.");
}

const { credential } = createStagingOperator(project);
const app = initializeApp({ projectId: project, credential }, "synthetic-staging-credential-rotation");
const auth = getAuth(app);
try {
  const rotated = access.accounts.map((account) => ({ ...account, password: randomBytes(32).toString("base64url") }));
  for (const account of rotated) {
    await auth.updateUser(account.uid, { password: account.password, disabled: false, emailVerified: true });
    await auth.revokeRefreshTokens(account.uid);
  }
  const temporaryPath = `${accessPath}.next-${process.pid}`;
  const file = await open(temporaryPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try {
    await file.writeFile(JSON.stringify({ ...access, rotatedAt: new Date().toISOString(), accounts: rotated }, null, 2));
    await file.sync();
  } finally {
    await file.close();
  }
  await chmod(temporaryPath, 0o600);
  await rename(temporaryPath, accessPath);
  console.log(JSON.stringify({ project, organizationId, rotatedAccounts: rotated.length, refreshTokensRevoked: rotated.length, secretsPrinted: false }, null, 2));
} finally {
  await deleteApp(app);
}

// Keep a failed temporary manifest from becoming an accidental credential artifact.
try { await unlink(`${accessPath}.next-${process.pid}`); } catch {}
}

main().catch((error) => {
  const code = String(error?.code ?? "unknown");
  const message = code === "auth/internal-error" || code === "PERMISSION_DENIED"
    ? "The Auth provider rejected the operation; no credential values were logged. Check Identity Toolkit API availability and operator permissions."
    : "Credential rotation stopped before completion; no credential values were logged.";
  console.error(JSON.stringify({ status: "rotation stopped", code, message, secretsPrinted: false }));
  process.exitCode = 1;
});
