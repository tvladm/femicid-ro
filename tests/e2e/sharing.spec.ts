import { expect, test } from "@playwright/test";

/** What search engines and shared links (Facebook, WhatsApp) see of each page. */
const PAGES: [path: string, title: string, canonical: string | null][] = [
  ["/", "Femicid România — Harta cazurilor de femicid", "/"],
  ["/moldova", "Harta cazurilor de femicid din Republica Moldova — Femicid România", "/moldova"],
  // No canonical address: it would drop the filters of a shared link.
  ["/cazuri?judet=cluj", "Cazuri — Femicid România", null],
  ["/statistici?judet=cluj", "Statistici — Femicid România", null],
  ["/metodologie", "Metodologie — Femicid România", "/metodologie"],
  ["/confidentialitate", "Confidențialitate — Femicid România", "/confidentialitate"],
  ["/contact", "Contact — Femicid România", "/contact"],
  ["/ajutor", "Ai nevoie de ajutor? — Femicid România", "/ajutor"],
];

test.describe("shared links", () => {
  for (const [path, title, canonical] of PAGES) {
    test(`${path} has its own title, description and picture`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveTitle(title);
      const meta = (key: string) => page.locator(`head meta[property="${key}"]`);
      await expect(meta("og:title")).toHaveAttribute("content", title);
      const description = await page.locator('head meta[name="description"]').getAttribute("content");
      expect(description!.length).toBeGreaterThan(50);
      await expect(meta("og:description")).toHaveAttribute("content", description!);
      // Without a configured address (NEXT_PUBLIC_SITE_URL) the build and the server name different ports, so there can be two.
      await expect(meta("og:image").first()).toHaveAttribute("content", /\/share\.jpg$/);
      await expect(page.locator('head meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
      await expect(meta("og:url")).toHaveCount(0);
      const link = page.locator('head link[rel="canonical"]');
      if (canonical === null) await expect(link).toHaveCount(0);
      else expect(new URL((await link.getAttribute("href"))!, page.url()).pathname).toBe(canonical);
    });
  }

  test("the picture and the small icon exist", async ({ request }) => {
    const picture = await request.get("/share.jpg");
    expect(picture.status()).toBe(200);
    expect(picture.headers()["content-type"]).toBe("image/jpeg");
    expect((await picture.body()).length).toBeLessThan(300_000); // WhatsApp leaves out larger ones
    expect((await request.get("/favicon.ico")).status()).toBe(200);
  });
});

test("a page is loaded in advance only when someone is about to open it", async ({ page }) => {
  const loaded: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.searchParams.has("_rsc")) loaded.push(url.pathname);
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(loaded).toEqual([]);
  const link = page.getByRole("navigation", { name: "Navigație principală" }).getByRole("link", { name: "Metodologie" });
  await link.hover();
  await expect.poll(() => loaded).toContain("/metodologie");
  expect(new Set(loaded)).toEqual(new Set(["/metodologie"]));
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name: "Cum numărăm cazurile" })).toBeVisible();
});
