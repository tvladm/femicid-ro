import { afterEach, describe, expect, it, vi } from "vitest";
import { countsVisits } from "@/lib/config/site";
import { countedAddress } from "@/lib/config/visits";

/** What /confidentialitate promises about the count of visits. */

afterEach(() => {
  vi.unstubAllEnvs();
});

const SITE = "https://site.fictiv.test";

describe("counting visits", () => {
  it("leaves out the filters, the words somebody searched for and the section", () => {
    expect(countedAddress(`${SITE}/cazuri?q=iasi&judet=iasi#rezultate-titlu`, "https://cautare.fictiv.test/")).toBe(`${SITE}/cazuri`);
    expect(countedAddress(`${SITE}/`, "")).toBe(`${SITE}/`);
  });

  it("never counts the help page", () => {
    for (const address of ["/ajutor", "/ajutor?a=1", "/ajutor#telefoane"]) expect(countedAddress(SITE + address, ""), address).toBeNull();
  });

  it("counts a visit once, without the page it came from on this site", () => {
    expect(countedAddress(`${SITE}/cazuri`, `${SITE}/ajutor`)).toBeNull();
    // Another site whose address begins the same way.
    expect(countedAddress(`${SITE}/cazuri`, `${SITE}.alt.test/`)).toBe(`${SITE}/cazuri`);
  });

  it("starts when the real site opens, never on fictional data", () => {
    vi.stubEnv("FEMICID_DATA_SOURCE", "database");
    vi.stubEnv("FEMICID_SITE_MODE", "private");
    expect(countsVisits()).toBe(false);
    vi.stubEnv("FEMICID_SITE_MODE", "");
    expect(countsVisits()).toBe(true);
    for (const demo of ["demo", "database-demo"]) {
      vi.stubEnv("FEMICID_DATA_SOURCE", demo);
      expect(countsVisits(), demo).toBe(false);
    }
  });
});
