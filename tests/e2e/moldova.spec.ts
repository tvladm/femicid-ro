import { expect, test } from "@playwright/test";
import { choosePeriod, trackConsole } from "./helpers";

test.describe("Republic of Moldova", () => {
  test("the switch leads to the other country and back, and stays in place", async ({ page }) => {
    await page.goto("/");
    const countries = page.locator("main:visible").getByRole("navigation", { name: "Țara de pe hartă" });
    const link = (name: string) => countries.getByRole("link", { name });
    const { y } = (await countries.boundingBox())!;
    await expect(link("România")).toHaveAttribute("aria-current", "page");

    await link("Republica Moldova").click();
    await expect(page).toHaveURL("/moldova");
    await expect(page.getByRole("heading", { level: 1, name: "Femicidul în Republica Moldova" })).toBeVisible();
    await expect(page).toHaveTitle(/Republica Moldova/);
    await expect(link("Republica Moldova")).toHaveAttribute("aria-current", "page");
    await expect(link("România")).not.toHaveAttribute("aria-current");
    const menu = page.getByRole("navigation", { name: "Navigație principală" });
    await expect(menu.getByRole("link", { name: "Hartă" })).toHaveAttribute("aria-current", "page");
    expect(Math.abs((await countries.boundingBox())!.y - y)).toBeLessThan(1);

    await link("România").click();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { level: 1, name: "Femicidul în România" })).toBeVisible();
  });

  test("shows every district and says that no case was added yet", async ({ page }) => {
    const tracker = trackConsole(page);
    await page.goto("/moldova");
    const districts = page.locator("main:visible path[data-county]");
    await expect(districts).toHaveCount(37);
    expect(new Set(await districts.evaluateAll((all) => all.map((d) => d.getAttribute("fill")))).size).toBe(1);
    await expect(page.getByRole("button", { name: "Chișinău: niciun caz adăugat încă" })).toBeVisible();

    await expect(page.getByText("Pentru 2026 nu am adăugat încă niciun caz din Republica Moldova.")).toBeVisible();
    await expect(page.getByText("Abia începem să adunăm cazurile.")).toBeVisible();
    await choosePeriod(page, "Toți anii");
    await expect(page.getByText("Nu am adăugat încă niciun caz din Republica Moldova.")).toBeVisible();
    await choosePeriod(page, "2025");
    await expect(page.getByText("Pentru 2025 nu am adăugat încă niciun caz din Republica Moldova.")).toBeVisible();

    await expect(page.getByLabel("Legenda hărții").getByRole("listitem")).toHaveText(["0", "1", "2", "3+"]);
    await expect(page.getByRole("link", { name: /MapSVG/ })).toHaveAttribute("href", "https://mapsvg.com/maps/moldova");
    await expect(page.getByRole("link", { name: /CC BY 4\.0/ })).toBeVisible();
    await page.waitForLoadState("networkidle");
    tracker.expectClean();
  });

  test("the map and its legend fit the first screen", async ({ page }) => {
    await page.goto("/moldova");
    const viewport = page.viewportSize()!;
    const map = (await page.locator("svg[role=group]").boundingBox())!;
    expect(map.height / viewport.height).toBeGreaterThan(0.65);
    const legend = (await page.getByLabel("Legenda hărții").boundingBox())!;
    expect(legend.y + legend.height).toBeLessThanOrEqual(viewport.height);
  });

  test("a district opens from the list, without numbers or a way to the Romanian archive", async ({ page }) => {
    await page.goto("/moldova");
    const list = page.getByLabel("Alege o zonă");
    await expect(list.locator("option")).toHaveCount(38);
    await expect(list.locator('option[value="MD-CU"]')).toHaveText("Chișinău");
    await list.selectOption("MD-CU");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Chișinău" })).toBeVisible();
    await expect(dialog).toContainText("Niciun caz adăugat încă");
    await expect(dialog).toContainText("Absența cazurilor documentate nu înseamnă că astfel de incidente nu au avut loc.");
    await expect(dialog.getByRole("link")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });
});
