import { describe, expect, it } from "vitest";
import { createPreviewToken, PREVIEW_HOURS, previewSecret, verifyPreviewToken } from "@/lib/config/preview";

const SECRET = "s".repeat(48);
const NOW = Date.UTC(2026, 11, 21, 9, 0, 0);

describe("administrator preview token", () => {
  it("accepts its own token until it expires", async () => {
    const token = await createPreviewToken(SECRET, NOW);
    expect(await verifyPreviewToken(token, SECRET, NOW)).toBe(true);
    expect(await verifyPreviewToken(token, SECRET, NOW + (PREVIEW_HOURS * 3600 - 5) * 1000)).toBe(true);
    expect(await verifyPreviewToken(token, SECRET, NOW + PREVIEW_HOURS * 3600 * 1000)).toBe(false);
  });

  it("rejects forged, altered or foreign tokens", async () => {
    const token = await createPreviewToken(SECRET, NOW);
    const [expires, sig] = token.split(".");
    expect(await verifyPreviewToken(`${Number(expires) + 3600}.${sig}`, SECRET, NOW)).toBe(false);
    expect(await verifyPreviewToken(`${expires}.${"0".repeat(64)}`, SECRET, NOW)).toBe(false);
    expect(await verifyPreviewToken(token, "t".repeat(48), NOW)).toBe(false);
    expect(await verifyPreviewToken(token, null, NOW)).toBe(false);
    expect(await verifyPreviewToken(undefined, SECRET, NOW)).toBe(false);
    expect(await verifyPreviewToken("garbage", SECRET, NOW)).toBe(false);
    // A far-future expiry is refused even with a valid signature from the same key.
    const far = await createPreviewToken(SECRET, NOW + 30 * 24 * 3600 * 1000);
    expect(await verifyPreviewToken(far, SECRET, NOW)).toBe(false);
  });

  it("needs a long sync secret", () => {
    expect(previewSecret({})).toBeNull();
    expect(previewSecret({ FEMICID_SYNC_SECRET: "short" })).toBeNull();
    expect(previewSecret({ FEMICID_SYNC_SECRET: SECRET })).toBe(SECRET);
  });
});
