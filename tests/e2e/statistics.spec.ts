import { expect, test } from "@playwright/test";
import { trackConsole } from "./helpers";

test.describe("statistics", () => {
  test("opens with the total for all periods, without console errors", async ({ page }) => {
    const consoleTracker = trackConsole(page);
    await page.goto("/statistici");
    await expect(page.getByRole("radio", { name: "Toate perioadele" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByText("Din 2024 până la 15 decembrie 2026 au fost documentate 135 de cazuri.")).toBeVisible();
    await expect(page.getByText(/În ele sunt documentate 121 de victime; în 16 cazuri numărul victimelor nu este cunoscut/)).toBeVisible();
    await page.waitForLoadState("networkidle");
    consoleTracker.expectClean();
  });

  test("period and county filters sync with the URL", async ({ page }) => {
    await page.goto("/statistici");
    await page.getByRole("radio", { name: "2026" }).click();
    await expect(page).toHaveURL(/\?an=2026$/);
    await expect(
      page.getByText("Din 1 ianuarie până la 15 decembrie 2026 au fost documentate 46 de cazuri, față de 45 în aceeași perioadă din 2025."),
    ).toBeVisible();
    await page.getByLabel("Județ", { exact: true }).selectOption("CJ");
    await expect(page).toHaveURL(/\?judet=cluj&an=2026$/);
    await expect(page.getByText(/^În județul Cluj, din 1 ianuarie până la 15 decembrie 2026 au fost documentate 6 cazuri/)).toBeVisible();
  });

  test("shows an unfinished year next to the same span of earlier years", async ({ page }) => {
    await page.goto("/statistici");
    const years = page.locator("section[aria-labelledby=evolutie] > div > ol > li");
    await expect(years).toHaveCount(3);
    await expect(years.nth(0)).toContainText("202646 de cazuripână la 15 decembrie");
    await expect(years.nth(1)).toContainText("202548 de cazuri45 până la 15 decembrie");
  });

  test("a month opens exactly the cases it counts", async ({ page }) => {
    await page.goto("/statistici?judet=cluj");
    await page.getByRole("link", { name: "ianuarie 2026: 2 cazuri. Vezi cazurile" }).click();
    await expect(page).toHaveURL(/\/cazuri\?judet=cluj&an=2026&luna=1$/);
    await expect(page.locator("#rezultate-titlu")).toHaveText("2 cazuri");
  });

  test("the small map selects and clears a county", async ({ page }) => {
    await page.goto("/statistici?an=2026");
    await page.waitForLoadState("networkidle");
    const map = page.locator("section[aria-labelledby=geografie] svg").last();
    const cluj = map.locator('path[data-code="CJ"]');
    await cluj.click();
    await expect(page).toHaveURL(/\?judet=cluj&an=2026$/);
    await expect(page.getByLabel("Județ", { exact: true })).toHaveValue("CJ");
    await cluj.click();
    await expect(page).toHaveURL(/\?an=2026$/);
  });

  test("every figure is also available as a table", async ({ page }) => {
    await page.goto("/statistici?an=2025");
    await page.getByText("Vezi datele ca tabele").click();
    const tables = page.locator("section[aria-labelledby=cum-citim] table");
    await expect(tables).toHaveCount(6);
    await expect(tables.first()).toBeVisible();
    await expect(tables.first().locator("tbody tr")).toHaveCount(12);
    await expect(tables.first().locator("tfoot tr").first()).toHaveText("Total464841");
  });

  test("small groups are suppressed in a single county", async ({ page }) => {
    await page.goto("/statistici?judet=cluj");
    await expect(page.locator("section[aria-labelledby=varsta]").getByText("1–2", { exact: true }).first()).toBeVisible();
  });

  test("downloads aggregated CSV labelled as demo data", async ({ page }) => {
    await page.goto("/statistici?an=2026");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /CSV/ }).click()]);
    expect(download.suggestedFilename()).toBe("femicid-ro-statistici-2026-demonstrativ.csv");
  });
});
