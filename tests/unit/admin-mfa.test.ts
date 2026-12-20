import { describe, expect, it } from "vitest";
import { getAdminMfaMode, signInStep } from "@/lib/config/admin-mfa";
import { checkProductionEnv } from "@/lib/config/production-check";

describe("FEMICID_ADMIN_MFA", () => {
  it("is required unless explicitly turned off", () => {
    expect(getAdminMfaMode({})).toBe("required");
    expect(getAdminMfaMode({ FEMICID_ADMIN_MFA: " required " })).toBe("required");
    expect(getAdminMfaMode({ FEMICID_ADMIN_MFA: "off" })).toBe("off");
    expect(() => getAdminMfaMode({ FEMICID_ADMIN_MFA: "no" })).toThrow(/Unsupported FEMICID_ADMIN_MFA/);
  });

  it("asks for enrollment only when required", () => {
    expect(signInStep("aal1", 0, "required")).toBe("mfa_enroll");
    expect(signInStep("aal1", 0, "off")).toBe("ok");
  });

  it("keeps asking for the code on accounts that set up an authenticator", () => {
    expect(signInStep("aal1", 1, "required")).toBe("mfa_verify");
    expect(signInStep("aal1", 1, "off")).toBe("mfa_verify");
    expect(signInStep(undefined, 1, "off")).toBe("mfa_verify");
  });

  it("accepts a verified second factor in both modes", () => {
    expect(signInStep("aal2", 1, "required")).toBe("ok");
    expect(signInStep("aal2", 1, "off")).toBe("ok");
  });

  it("is reported by the production check", () => {
    const find = (env: Record<string, string>) =>
      checkProductionEnv(env).find((r) => r.message.includes("authenticator") || r.message.includes("FEMICID_ADMIN_MFA"));
    expect(find({})?.level).toBe("ok");
    expect(find({ FEMICID_ADMIN_MFA: "off" })?.level).toBe("warn");
    expect(find({ FEMICID_ADMIN_MFA: "maybe" })?.level).toBe("fail");
  });
});
