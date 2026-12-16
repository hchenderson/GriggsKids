import { describe, expect, it } from "vitest";
import { CONFIRMATION, parseArguments, validateExecution, viewportSize } from "./staging-role-acceptance.mjs";

describe("staging role acceptance safety", () => {
  it("requires an allowlisted role and explicit synthetic-staging confirmation", () => {
    expect(() => validateExecution(parseArguments(["--role=unknown", `--confirm=${CONFIRMATION}`]))).toThrow("not allowlisted");
    expect(() => validateExecution(parseArguments(["--role=owner"]))).toThrow("synthetic-only warning");
  });

  it("supports only bounded review viewports", () => {
    expect(viewportSize("mobile")).toEqual({ width: 402, height: 844 });
    expect(() => validateExecution(parseArguments(["--role=owner", "--viewport=wide", `--confirm=${CONFIRMATION}`]))).toThrow("not allowlisted");
  });

  it("does not accept emulator configuration for deployed tests", () => {
    const original = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS;
    process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true";
    try { expect(() => validateExecution(parseArguments(["--role=owner", `--confirm=${CONFIRMATION}`]))).toThrow("Emulator configuration"); }
    finally { if (original === undefined) delete process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS; else process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS = original; }
  });
});
