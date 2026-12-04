import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ callable: vi.fn(), functions: {} }));
vi.mock("firebase/functions", () => ({ httpsCallable: mocks.callable }));
vi.mock("./client", () => ({ getFirebaseServices: () => ({ functions: mocks.functions }) }));
import { getPickupContextCommand } from "./commands";

describe("callable App Check registration", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

  it("requests a fresh limited-use attestation for deployed callable operations", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_FIREBASE_EMULATORS", "false");
    mocks.callable.mockReturnValue(async () => ({ data: { children: [] } }));
    await getPickupContextCommand({ organizationId: "synthetic-org", serviceInstanceId: "synthetic-service" });
    expect(mocks.callable).toHaveBeenCalledWith(mocks.functions, "getPickupContext", { limitedUseAppCheckTokens: true });
  });

  it("keeps local emulator calls isolated from attestation services", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_FIREBASE_EMULATORS", "true");
    mocks.callable.mockReturnValue(async () => ({ data: { children: [] } }));
    await getPickupContextCommand({ organizationId: "synthetic-org", serviceInstanceId: "synthetic-service" });
    expect(mocks.callable).toHaveBeenCalledWith(mocks.functions, "getPickupContext", { limitedUseAppCheckTokens: false });
  });
});
