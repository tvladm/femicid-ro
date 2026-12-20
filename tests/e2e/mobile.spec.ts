import { expect, test } from "@playwright/test";
import { interiorPoint, trackConsole } from "./helpers";

test.describe("mobile", () => {
  test("no horizontal overflow and a usable map", async ({ page }) => {
    const tracker = trackConsole(page);
    await page.goto("/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const box = (await page.locator("svg[role=group]").boundingBox())!;
    expect(box.width).toBeGreaterThan(page.viewportSize()!.width * 0.85);
    await page.waitForLoadState("networkidle");
    tracker.expectClean();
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
});
