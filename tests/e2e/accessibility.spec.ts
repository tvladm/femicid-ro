import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { clickCounty } from "./helpers";

/**
 * Automated WCAG 2.1 A/AA checks with axe-core. Automated checks catch only
 * part of accessibility problems; keyboard and screen-reader behaviour is
 * covered by the functional tests.
 */
const PAGES = [
  "/",
  "/moldova",
  "/cazuri",
  "/cazuri?judet=cluj&an=2026",
  "/cazuri?q=inexistent",
  "/cazuri?tara=moldova",
  "/statistici",
  "/statistici?an=toti&judet=cluj",
  "/statistici?tara=moldova",
  "/statistici?vezi=judete",
  "/statistici?vezi=victime",
  "/statistici?vezi=autori",
  "/statistici?vezi=autori&judet=cluj",
  "/metodologie",
  "/confidentialitate",
  "/contact",
  "/ajutor",
  "/demonstrativ/articol/demo-art-0001",
  "/pagina-inexistenta",
];

async function scan(page: import("@playwright/test").Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 5).join(", ")}`);
}

test.describe("accessibility (axe-core)", () => {
  for (const path of PAGES) {
    test(`${path} has no WCAG A/AA violations`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const violations = await scan(page);
      expect(violations, violations.join("\n")).toEqual([]);
    });
  }

  test("open county popover has no violations", async ({ page }) => {
    await page.goto("/");
    await clickCounty(page, "CJ");
    await expect(page.getByRole("dialog")).toBeVisible();
    const violations = await scan(page);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  test("a statistics table has no violations", async ({ page }) => {
    await page.goto("/statistici?an=2025");
    await page.getByRole("button", { name: "Vezi ca tabel" }).click();
    await expect(page.getByRole("table")).toBeVisible();
    const violations = await scan(page);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  test("the open rows of the methodology have no violations", async ({ page }) => {
    await page.goto("/metodologie");
    for (const row of await page.locator("main:visible details > summary").all()) await row.click();
    await expect(page.locator("main:visible details:not([open])")).toHaveCount(0);
    const violations = await scan(page);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  test("the archive's less common filters have no violations", async ({ page }) => {
    await page.goto("/cazuri?mediu=rural");
    await page.getByRole("button", { name: "Mai multe filtre" }).click();
    const violations = await scan(page);
    expect(violations, violations.join("\n")).toEqual([]);
  });
});
