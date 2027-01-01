import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import sitemap from "@/app/sitemap";
import { getSiteMode, isReachableWhenPrivate } from "@/lib/config/site-mode";
import { config, proxy } from "@/proxy";

/** FEMICID_SITE_MODE=private: public pages closed, admin and sync open. */

afterEach(() => {
  delete process.env.FEMICID_SITE_MODE;
  vi.unstubAllEnvs();
});

const run = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) => proxy(new NextRequest(`https://site.fictiv.test${path}`, init));
const passesThrough = (r: Response) => r.headers.get("x-middleware-next") === "1";

describe("site mode", () => {
  it("defaults to public and rejects unknown values", () => {
    expect(getSiteMode()).toBe("public");
    process.env.FEMICID_SITE_MODE = "public";
    expect(getSiteMode()).toBe("public");
    process.env.FEMICID_SITE_MODE = "closed";
    expect(() => getSiteMode()).toThrow(/FEMICID_SITE_MODE/);
  });

  it("keeps only the admin area and the sync endpoint reachable", () => {
    for (const p of ["/admin", "/admin/candidati", "/admin/auth/confirm", "/api/sync"]) expect(isReachableWhenPrivate(p), p).toBe(true);
    for (const p of ["/", "/cazuri", "/administrator", "/api/sync2", "/api/other", "/robots.txt", "/sitemap.xml"]) expect(isReachableWhenPrivate(p), p).toBe(false);
  });

  it("public mode passes every request through without cookies", async () => {
    for (const p of ["/", "/cazuri?judet=cluj", "/robots.txt"]) {
      const r = await run(p);
      expect(passesThrough(r), p).toBe(true);
      expect(r.headers.get("set-cookie")).toBeNull();
    }
  });

  it("private mode answers public pages with the placeholder only", async () => {
    process.env.FEMICID_SITE_MODE = "private";
    for (const p of ["/", "/moldova", "/cazuri", "/cazuri/caz-fictiv", "/statistici", "/ajutor", "/sitemap.xml", "/demonstrativ/articol/1"]) {
      const r = await run(p, { headers: { rsc: "1" } });
      expect(passesThrough(r), p).toBe(false);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(r.headers.get("x-robots-tag")).toContain("noindex");
      expect(r.headers.get("content-type")).toContain("text/html");
      const body = await r.text();
      expect(body).toContain("Platforma este în pregătire");
      expect(body.replace(/<style>[\s\S]*<\/style>/, "")).not.toMatch(/\d{3,}/); // no phone numbers or counts
    }
    const robots = await run("/robots.txt");
    expect(await robots.text()).toBe("User-agent: *\nDisallow: /\n");
  });

  it("private mode still serves the admin area and the sync endpoint", async () => {
    process.env.FEMICID_SITE_MODE = "private";
    const admin = await run("/admin/candidati");
    expect(passesThrough(admin)).toBe(true);
    expect(admin.headers.get("cache-control")).toBe("private, no-store");
    expect(passesThrough(await run("/api/sync", { method: "POST" }))).toBe(true);
  });

  it("runs on public paths but not on build assets", () => {
    const re = new RegExp(`^${config.matcher[0]}$`);
    for (const p of ["/", "/cazuri", "/admin", "/api/sync", "/robots.txt"]) expect(re.test(p), p).toBe(true);
    for (const p of ["/_next/static/chunks/a.js", "/_next/image", "/icon.svg", "/apple-icon.png"]) expect(re.test(p), p).toBe(false);
  });
});

describe("sitemap", () => {
  it("is empty until search engines are allowed, then names every public page", () => {
    vi.stubEnv("FEMICID_DATA_SOURCE", "database");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://site.fictiv.test");
    expect(sitemap()).toEqual([]);
    vi.stubEnv("FEMICID_ALLOW_INDEXING", "true");
    expect(sitemap().map((page) => new URL(page.url).pathname)).toEqual([
      "/",
      "/moldova",
      "/cazuri",
      "/statistici",
      "/metodologie",
      "/confidentialitate",
      "/contact",
      "/ajutor",
    ]);
  });
});
