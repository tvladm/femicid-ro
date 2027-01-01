import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { storageState } from "./helpers";

async function scan(page: Page) {
  const results = await new AxeBuilder({ page })
    .include("body")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 5).join(", ")}`);
}

test.describe("admin accessibility (axe-core)", () => {
  for (const path of ["/admin/conectare", "/admin/conectare/resetare"]) {
    test(`${path} has no WCAG A/AA violations`, async ({ page }) => {
      await page.goto(path);
      expect(await scan(page)).toEqual([]);
    });
  }

  test.describe("signed in", () => {
    test.use({ storageState: storageState("admin") });
    for (const path of ["/admin", "/admin/cazuri", "/admin/cazuri?statut=published&judet=CJ", "/admin/cazuri/nou", "/admin/jurnal", "/admin/mesaje", "/admin/setari", "/admin/administratori", "/admin/candidati", "/admin/candidati?statut=all", "/admin/import", "/admin/surse", "/admin/surse/noua", "/admin/surse/catalog", "/admin/cautare-istorica", "/admin/sincronizare"]) {
      test(`${path} has no WCAG A/AA violations`, async ({ page }) => {
        await page.goto(path);
        await expect(page.locator("main:visible h1")).toBeVisible();
        expect(await scan(page)).toEqual([]);
      });
    }

    test("a case page has no WCAG A/AA violations", async ({ page }) => {
      await page.goto("/admin/cazuri?statut=published");
      await page.locator("main:visible tbody a").first().click();
      await page.waitForURL(/\/admin\/cazuri\/[0-9a-f-]{36}$/);
      await expect(page.locator("main:visible #istoric")).toBeVisible();
      expect(await scan(page)).toEqual([]);
    });
  });
});
