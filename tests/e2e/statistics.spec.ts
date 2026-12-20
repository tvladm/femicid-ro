import { expect, test } from "@playwright/test";
import { trackConsole } from "./helpers";

test.describe("statistics", () => {
  test("shows the overview for all periods without console errors", async ({ page }) => {
    const consoleTracker = trackConsole(page);
    await page.goto("/statistici");
    await expect(page.getByRole("radio", { name: "Toate perioadele" })).toHaveAttribute("aria-checked", "true");
    const figures = page.locator("dl > div");
    await expect(figures.first()).toContainText("Incidente documentate");
    await expect(figures.first().locator("dd").first()).toHaveText("135");
    await expect(page.getByText("Pentru o comparație între perioade echivalente, selectează un an.")).toBeVisible();
    await page.waitForLoadState("networkidle");
    consoleTracker.expectClean();
  });

  test("period and county filters sync with the URL", async ({ page }) => {
    await page.goto("/statistici");
    await page.getByRole("radio", { name: "2026" }).click();
    await expect(page).toHaveURL(/\?an=2026$/);
    await expect(page.locator("dl > div").first().locator("dd").first()).toHaveText("46");
    await expect(page.getByText(/În perioada 1 ianuarie – 15 decembrie 2026 au fost documentate 46 de cazuri/)).toBeVisible();
    await page.getByLabel("Județ", { exact: true }).selectOption("CJ");
    await expect(page).toHaveURL(/\?judet=cluj&an=2026$/);
    await expect(page.locator("dl > div").first().locator("dd").first()).toHaveText("6");
  });

  test("marks the current year as incomplete", async ({ page }) => {
    await page.goto("/statistici");
    await expect(page.getByText(/2026 este un an incomplet/)).toBeVisible();
  });

  test("every chart has a table alternative", async ({ page }) => {
    await page.goto("/statistici?an=2025");
    const toggles = page.getByText("Vezi datele ca tabel");
    expect(await toggles.count()).toBeGreaterThanOrEqual(7);
    await toggles.first().click();
    await expect(page.locator("table").first()).toBeVisible();
    await expect(page.locator("table").first().locator("tbody tr")).toHaveCount(12);
  });

  test("chart values are reachable from the keyboard", async ({ page }) => {
    await page.goto("/statistici?an=2025");
    // Key handlers attach on hydration.
    await page.waitForLoadState("networkidle");
    const chart = page.locator("figure").first().locator("[role=group]");
    await chart.focus();
    await page.keyboard.press("ArrowRight");
    await expect(chart.locator("p[aria-live]")).toHaveText(/^ianuarie 2025: \d+ (caz|cazuri)$/);
  });

  test("small groups are suppressed in a single county", async ({ page }) => {
    await page.goto("/statistici?judet=cluj");
    await expect(page.locator("#varsta").locator("..").getByText("1–2").first()).toBeVisible();
  });

  test("downloads aggregated CSV labelled as demo data", async ({ page }) => {
    await page.goto("/statistici?an=2026");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /CSV/ }).click()]);
    expect(download.suggestedFilename()).toBe("femicid-ro-statistici-2026-demonstrativ.csv");
  });
});
