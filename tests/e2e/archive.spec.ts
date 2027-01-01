import { expect, test } from "@playwright/test";
import { clickCounty, trackConsole } from "./helpers";

const heading = "#rezultate-titlu";

test.describe("cases archive", () => {
  test("lists every case without console errors", async ({ page }) => {
    const consoleTracker = trackConsole(page);
    await page.goto("/cazuri");
    await expect(page.getByRole("heading", { level: 1, name: "Toate cazurile" })).toBeVisible();
    await expect(page.locator(heading)).toHaveText("135 de cazuri");
    await expect(page.getByRole("status")).toContainText("afișate 1–20");
    await expect(page.locator("ol > li h4")).toHaveCount(20);
    await page.waitForLoadState("networkidle");
    consoleTracker.expectClean();
  });

  test("search ignores diacritics and syncs the URL", async ({ page }) => {
    await page.goto("/cazuri");
    await page.getByLabel("Caută în arhivă").fill("iasi");
    await expect(page.locator(heading)).toHaveText("5 cazuri");
    await expect(page).toHaveURL(/\/cazuri\?q=iasi$/);
    await page.getByLabel("Caută în arhivă").fill("Iași");
    await expect(page.locator(heading)).toHaveText("5 cazuri");
  });

  test("filters update the URL and the back button restores them", async ({ page }) => {
    await page.goto("/cazuri");
    await page.getByLabel("An", { exact: true }).selectOption("2025");
    await expect(page).toHaveURL(/\?an=2025$/);
    await expect(page.locator(heading)).toHaveText("48 de cazuri");
    await page.getByRole("button", { name: "Mai multe filtre" }).click();
    await page.getByLabel("Luna").selectOption("10");
    await expect(page).toHaveURL(/\?an=2025&luna=10$/);
    await page.goBack();
    await expect(page).toHaveURL(/\?an=2025$/);
    await expect(page.locator(heading)).toHaveText("48 de cazuri");
    await expect(page.getByLabel("Luna")).toHaveValue("");
  });

  test("shows one country at a time, and says that the Republic of Moldova has no case yet", async ({ page }) => {
    await page.goto("/cazuri?judet=cluj&an=2025");
    const country = (name: string) => page.locator("main:visible").getByRole("navigation", { name: "Țara" }).getByRole("link", { name });
    await expect(country("România")).toHaveAttribute("aria-current", "page");
    await expect(page.locator(heading)).toHaveText("1 caz");
    // The list arrives hidden; until it is shown, the switch of the loading page opens the whole archive.
    await expect(page.locator(heading)).toBeVisible();

    await country("Republica Moldova").click();
    await expect(page).toHaveURL(/\/cazuri\?tara=moldova&an=2025$/);
    await expect(country("Republica Moldova")).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: "Toate cazurile" })).toBeVisible();
    await expect(page.getByText("Urmează să adunăm cazurile din Republica Moldova.")).toBeVisible();
    await expect(page.getByText("Niciun caz adăugat încă")).toBeVisible();
    await expect(page.locator(heading)).toHaveCount(0);

    const district = page.getByLabel("Raion");
    await expect(district.locator("option")).toHaveCount(38);
    await district.selectOption({ label: "Chișinău" });
    await expect(page).toHaveURL(/\?raion=chisinau&an=2025$/);

    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(/\?judet=cluj&an=2025$/);
    await expect(page.getByLabel("Județ")).toHaveValue("CJ");
    await expect(page.locator(heading)).toHaveText("1 caz");
  });

  test("names the year chosen on the map before its first case", async ({ page }) => {
    await page.goto("/cazuri?judet=cluj&an=2031");
    await expect(page.getByLabel("An", { exact: true })).toHaveValue("2031");
    await expect(page.locator(heading)).toHaveText("0 cazuri");
  });

  test("less common filters are folded away until needed", async ({ page }) => {
    await page.goto("/cazuri");
    const more = page.getByRole("button", { name: "Mai multe filtre" });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByLabel("Urban sau rural")).toBeHidden();
    await more.click();
    await page.getByLabel("Urban sau rural").selectOption("rural");
    await expect(page).toHaveURL(/\?mediu=rural$/);

    // A shared link names the filter above the results, also while the section is closed.
    await page.goto("/cazuri?mediu=rural");
    await expect(page.getByRole("button", { name: "Mai multe filtre" })).toHaveAttribute("aria-expanded", "false");
    await page.getByRole("button", { name: /rural.*elimină filtrul/i }).click();
    await expect(page).toHaveURL(/\/cazuri$/);
  });

  test("removing a filter tag and resetting filters", async ({ page }) => {
    await page.goto("/cazuri?judet=iasi&an=2025&luna=10");
    await expect(page.getByLabel("Județ")).toHaveValue("IS");
    await page.getByRole("button", { name: /Luna: octombrie/ }).click();
    await expect(page).toHaveURL(/\?judet=iasi&an=2025$/);
    await page.getByRole("button", { name: "Resetează filtrele" }).click();
    await expect(page).toHaveURL(/\/cazuri$/);
    await expect(page.locator(heading)).toHaveText("135 de cazuri");
  });

  test("pagination moves focus to the results", async ({ page }) => {
    await page.goto("/cazuri");
    await page.getByRole("link", { name: "Pagina 2" }).click();
    await expect(page).toHaveURL(/\?pagina=2$/);
    await expect(page.getByRole("status")).toContainText("afișate 21–40");
    await expect(page.locator(heading)).toBeFocused();
  });

  test("empty results explain themselves", async ({ page }) => {
    await page.goto("/cazuri?q=inexistent");
    await expect(page.locator(heading)).toHaveText("0 cazuri");
    await expect(page.getByText("Niciun caz nu corespunde criteriilor selectate.")).toBeVisible();
    await page.getByRole("button", { name: "Arată toate cazurile" }).click();
    await expect(page.locator(heading)).toHaveText("135 de cazuri");
  });

  test("date range notes cases without an incident date", async ({ page }) => {
    await page.goto("/cazuri?an=2026&de_la=2026-01-01&pana_la=2026-12-31");
    await expect(page.getByText(/fără data incidentului nu (este inclus|sunt incluse)/)).toBeVisible();
  });

  test("minors appear only as an age group", async ({ page }) => {
    await page.goto("/cazuri?varsta=sub-18");
    await expect(page.locator(heading)).toHaveText("1 caz");
    await expect(page.locator("ol > li").first()).toContainText("Sub 18 ani");
  });

  test("county link from the map opens the filtered archive", async ({ page }) => {
    await page.goto("/");
    await clickCounty(page, "CJ");
    await page.getByRole("dialog").getByRole("link", { name: /Vezi toate cazurile din Cluj/ }).click();
    await expect(page).toHaveURL(/\/cazuri\?judet=cluj&an=2026$/);
    await expect(page.locator(heading)).toHaveText("6 cazuri");
  });
});
