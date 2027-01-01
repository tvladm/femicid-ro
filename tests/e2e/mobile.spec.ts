import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { interiorPoint, trackConsole } from "./helpers";

test.describe("mobile", () => {
  for (const path of ["/", "/moldova"]) {
    test(`${path} has no horizontal overflow and a usable map`, async ({ page }) => {
      const tracker = trackConsole(page);
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const box = (await page.locator("svg[role=group]").boundingBox())!;
      expect(box.width).toBeGreaterThan(page.viewportSize()!.width * 0.85);
      await page.waitForLoadState("networkidle");
      tracker.expectClean();
    });
  }

  test("the header fits every phone width", async ({ page }) => {
    for (const width of [320, 340, 352, 360, 368, 375, 412, 430]) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto("/ajutor");
      const menu = (await page.getByRole("button", { name: "Deschide meniul" }).boundingBox())!;
      const help = (await page.getByRole("banner").getByRole("link", { name: /jutor/ }).boundingBox())!;
      const home = (await page.getByRole("banner").getByRole("link", { name: /pagina principală/ }).boundingBox())!;
      expect(menu.x + menu.width, `menu at ${width}px`).toBeLessThanOrEqual(width);
      expect(help.x - (home.x + home.width), `gap at ${width}px`).toBeGreaterThanOrEqual(10);
      expect(menu.x - (help.x + help.width), `gap at ${width}px`).toBeGreaterThanOrEqual(6);
    }
  });

  test("tapping a county opens a bottom sheet that can be closed", async ({ page }) => {
    await page.goto("/");
    const path = page.locator('path[data-county="CJ"]');
    await path.tap({ position: await interiorPoint(page, "CJ") });
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("heading", { name: "Cluj" })).toBeVisible();
    const box = (await sheet.boundingBox())!;
    const vp = page.viewportSize()!;
    expect(Math.round(box.y + box.height)).toBeGreaterThanOrEqual(vp.height - 1);
    expect(box.height).toBeLessThan(vp.height * 0.8);
    await sheet.getByRole("button", { name: /Închide/ }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("mobile menu opens and navigates", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Deschide meniul" }).click();
    await page.getByRole("navigation", { name: "Navigație principală (mobil)" }).getByRole("link", { name: "Statistici" }).click();
    await expect(page).toHaveURL("/statistici");
    await expect(page.getByRole("button", { name: "Deschide meniul" })).toBeVisible();
  });

  for (const path of [
    "/cazuri",
    "/cazuri?tara=moldova",
    "/statistici",
    "/statistici?vezi=judete",
    "/statistici?vezi=autori",
    "/statistici?raion=basarabeasca",
    "/metodologie",
    "/confidentialitate",
    "/contact",
    "/ajutor",
  ]) {
    test(`${path} fits the screen without horizontal overflow`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("less common archive filters open on demand and pass axe checks", async ({ page }) => {
    await page.goto("/cazuri?judet=cluj");
    await expect(page.getByLabel("Județ")).toHaveValue("CJ");
    await expect(page.getByLabel("Vârsta victimei")).toBeHidden();
    await page.getByRole("button", { name: "Mai multe filtre" }).click();
    await expect(page.getByLabel("Vârsta victimei")).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  test("county bottom sheet passes axe checks", async ({ page }) => {
    await page.goto("/");
    const path = page.locator('path[data-county="CJ"]');
    await path.click({ position: await interiorPoint(page, "CJ") });
    await expect(page.getByRole("dialog")).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});
