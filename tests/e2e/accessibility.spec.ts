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
  "/cazuri",
  "/cazuri?judet=cluj&an=2026",
  "/cazuri?q=inexistent",
  "/statistici",
  "/statistici?an=2026&judet=cluj",
  "/despre",
  "/confidentialitate",
  "/ajutor",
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

  test("statistics table views have no violations", async ({ page }) => {
    await page.goto("/statistici?an=2025");
    for (const toggle of await page.getByText("Vezi datele ca tabel").all()) await toggle.click();
    const violations = await scan(page);
    expect(violations, violations.join("\n")).toEqual([]);
  });
});
