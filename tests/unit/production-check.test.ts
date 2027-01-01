import { describe, expect, it } from "vitest";
import { checkProductionEnv } from "@/lib/config/production-check";

/** Values are fictional; the check must never echo them. */
const GOOD = {
  FEMICID_DATA_SOURCE: "database",
  FEMICID_SITE_MODE: "private",
  DATABASE_URL: "postgresql://femicid_web.fictivref:Fictiv-Parola-9x7Qk2@aws-0-eu-central-1.pooler.supabase.com:6543/postgres",
  SUPABASE_URL: "https://fictivref.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fictiv0123456789",
  NEXT_PUBLIC_SITE_URL: "https://femicid-fictiv.vercel.app",
  FEMICID_SYNC_SECRET: "fictiv-a8F3kQ9zL2mX7vB4nR6tY1wE5uI0oP",
};

const fails = (env: Record<string, string | undefined>) => checkProductionEnv(env).filter((r) => r.level === "fail").map((r) => r.message);

describe("production configuration check", () => {
  it("accepts a complete private-stage configuration", () => {
    expect(fails(GOOD)).toEqual([]);
  });

  it("never repeats configured values in its messages", () => {
    const text = JSON.stringify(checkProductionEnv({ ...GOOD, SUPABASE_SECRET_KEY: "sb_secret_fictiv-valoare", FEMICID_SYNC_SECRET: "scurt-fictiv" }));
    const secrets = [GOOD.DATABASE_URL, "Fictiv-Parola-9x7Qk2", "fictivref", GOOD.SUPABASE_PUBLISHABLE_KEY, GOOD.FEMICID_SYNC_SECRET, "sb_secret_fictiv-valoare", "scurt-fictiv"];
    for (const value of secrets) expect(text).not.toContain(value);
  });

  it("refuses demo data, secret keys on the website and test settings", () => {
    expect(fails({ ...GOOD, FEMICID_DATA_SOURCE: "demo" })).toEqual([expect.stringContaining("FEMICID_DATA_SOURCE")]);
    expect(fails({ ...GOOD, SUPABASE_SECRET_KEY: "sb_secret_x" })).toEqual([expect.stringContaining("SUPABASE_SECRET_KEY must not")]);
    expect(fails({ ...GOOD, SUPABASE_PUBLISHABLE_KEY: "sb_secret_x" })[0]).toContain("SECRET key");
    const serviceJwt = `x.${Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url")}.y`;
    expect(fails({ ...GOOD, SUPABASE_PUBLISHABLE_KEY: serviceJwt })[0]).toContain("SECRET key");
    expect(fails({ ...GOOD, FEMICID_TEST_FETCH_HOSTS: "a=b:1" })).toEqual([expect.stringContaining("tests only")]);
  });

  it("refuses the postgres role, weak sync secrets and contradictory indexing", () => {
    expect(fails({ ...GOOD, DATABASE_URL: GOOD.DATABASE_URL.replace("femicid_web.fictivref", "postgres.fictivref") })[0]).toContain("femicid_web");
    expect(fails({ ...GOOD, FEMICID_SYNC_SECRET: "x".repeat(40) })[0]).toContain("random value");
    expect(fails({ ...GOOD, FEMICID_SYNC_SECRET: undefined })[0]).toContain("not set");
    expect(fails({ ...GOOD, FEMICID_ALLOW_INDEXING: "true" })[0]).toContain("contradicts");
    expect(fails({ ...GOOD, FEMICID_SITE_MODE: "closed" })[0]).toContain("FEMICID_SITE_MODE");
    expect(fails({ ...GOOD, NEXT_PUBLIC_SITE_URL: "http://femicid-fictiv.vercel.app" })[0]).toContain("https");
  });

  it("warns about the session pooler and checks the optional AI settings", () => {
    const pooled = checkProductionEnv({ ...GOOD, DATABASE_URL: GOOD.DATABASE_URL.replace(":6543", ":5432") });
    expect(pooled.some((r) => r.level === "warn" && r.message.includes("6543"))).toBe(true);
    expect(fails({ ...GOOD, FEMICID_AI_PROVIDER: "anthropic" })[0]).toContain("ANTHROPIC_API_KEY");
    expect(fails({ ...GOOD, FEMICID_SYNC_MAX_SECONDS: "400" })[0]).toContain("280");
  });

  it("names what a public site still lacks", () => {
    const warnings = (env: Record<string, string | undefined>) =>
      checkProductionEnv({ ...GOOD, FEMICID_SITE_MODE: undefined, FEMICID_ALLOW_INDEXING: "true", ...env })
        .filter((r) => r.level === "warn")
        .map((r) => r.message.split(" ")[0]);
    expect(warnings({})).toEqual(expect.arrayContaining(["FEMICID_CONTACT_EMAIL", "FEMICID_OPERATOR_NAME"]));
    const complete = warnings({ FEMICID_CONTACT_EMAIL: "contact@fictiv.test", FEMICID_OPERATOR_NAME: "Asociația Fictivă" });
    expect(complete).not.toContain("FEMICID_CONTACT_EMAIL");
    expect(complete).not.toContain("FEMICID_OPERATOR_NAME");
    expect(checkProductionEnv(GOOD).map((r) => r.message).join(" ")).not.toContain("FEMICID_OPERATOR_NAME");
  });
});
