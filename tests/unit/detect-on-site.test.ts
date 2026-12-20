import { describe, expect, it } from "vitest";
import { isOnSite } from "@/lib/ingestion/detect";

describe("isOnSite", () => {
  const site = new URL("https://www.agentie.fictiv.test/");
  it("accepts the site's own host and subdomains", () => {
    expect(isOnSite("https://www.agentie.fictiv.test/rss", site)).toBe(true);
    expect(isOnSite("https://agentie.fictiv.test/feed/", site)).toBe(true);
    expect(isOnSite("https://static.agentie.fictiv.test/sitemap.xml", site)).toBe(true);
  });
  it("rejects feeds published elsewhere (proxies, feed generators, look-alike hosts)", () => {
    expect(isOnSite("https://proxy.fictiv.test/raw?url=https://agentie.fictiv.test/", site)).toBe(false);
    expect(isOnSite("https://altagentie.fictiv.test/feed", site)).toBe(false);
    expect(isOnSite("https://agentie.fictiv.test.example.test/feed", site)).toBe(false);
    expect(isOnSite("not a url", site)).toBe(false);
  });
});
