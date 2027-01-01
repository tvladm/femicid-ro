import { expect, test } from "@playwright/test";
import { CURRENT_YEAR, trackConsole } from "./helpers";

const title = (page: import("@playwright/test").Page) => page.locator("main:visible h1");

test.describe("statistics", () => {
  test("opens on the newest year with cases, month by month, without console errors", async ({ page }) => {
    const consoleTracker = trackConsole(page);
    await page.goto("/statistici");
    await expect(title(page)).toHaveText("46 de cazuri în 2026");
    await expect(page.getByLabel("An", { exact: true })).toHaveValue("2026");
    await expect(page.getByRole("tab", { name: "Pe luni" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText(/^În iunie am documentat 7 cazuri, cele mai multe din (acest an|2026)\.$/)).toBeVisible();
    await expect(page.getByText(/Date până la 15 decembrie 2026\. În aceeași perioadă din 2025: 45 de cazuri\./)).toBeVisible();
    await expect(page.getByRole("list", { name: "Cazuri pe luni în 2026" }).getByRole("listitem")).toHaveCount(12);
    await page.waitForLoadState("networkidle");
    consoleTracker.expectClean();
  });

  test("year and county sync with the address and the back button", async ({ page }) => {
    await page.goto("/statistici");
    await page.getByLabel("An", { exact: true }).selectOption("2025");
    await expect(page).toHaveURL(/\?an=2025$/);
    await expect(title(page)).toHaveText("48 de cazuri în 2025");
    await page.getByLabel("Județ", { exact: true }).selectOption("CJ");
    await expect(page).toHaveURL(/\?judet=cluj&an=2025$/);
    await expect(title(page)).toHaveText("1 caz în Cluj în 2025");
    await page.goBack();
    await expect(title(page)).toHaveText("48 de cazuri în 2025");
    await page.getByLabel("An", { exact: true }).selectOption("all");
    await expect(page).toHaveURL(/\?an=toti$/);
    await expect(title(page)).toHaveText(`135 de cazuri în 2024–${CURRENT_YEAR}`);
    await expect(page.getByRole("heading", { level: 3 })).toHaveText([/^2026/, /^2025/, /^2024/]);
  });

  test("shows one country at a time, and says that the Republic of Moldova has no case yet", async ({ page }) => {
    await page.goto("/statistici?judet=cluj&an=2025&vezi=judete");
    const country = (name: string) => page.locator("main:visible").getByRole("navigation", { name: "Țara" }).getByRole("link", { name });
    await country("Republica Moldova").click();
    await expect(page).toHaveURL(/\?tara=moldova&an=2025&vezi=judete$/);
    await expect(country("Republica Moldova")).toHaveAttribute("aria-current", "page");
    await expect(title(page)).toHaveText("Niciun caz adăugat încă");
    await expect(page.getByText("Urmează să adunăm cazurile din Republica Moldova.")).toBeVisible();
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /CSV/ })).toHaveCount(0);

    await page.getByLabel("Raion", { exact: true }).selectOption({ label: "Chișinău" });
    await expect(page).toHaveURL(/\?raion=chisinau&an=2025&vezi=judete$/);
    await expect(title(page)).toHaveText("Niciun caz adăugat încă în Chișinău");

    await country("România").click();
    await expect(page).toHaveURL(/\?an=2025&vezi=judete$/);
    await expect(title(page)).toHaveText("48 de cazuri în 2025");
    await expect(page.getByRole("tab", { name: "Pe județe" })).toHaveAttribute("aria-selected", "true");
  });

  test("tabs answer one question each and work from the keyboard", async ({ page }) => {
    await page.goto("/statistici");
    await page.getByRole("tab", { name: "Pe luni" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Pe județe" })).toBeFocused();
    await expect(page).toHaveURL(/\?vezi=judete$/);
    await expect(page.getByRole("heading", { level: 2, name: "În ce județe am documentat cazurile?" })).toBeVisible();
    await expect(page.getByText("În București am documentat 12 cazuri, cele mai multe din țară.")).toBeVisible();
    await expect(page.getByText("Cazuri în 21 din cele 42 de județe (cu București).")).toBeVisible();
    await page.getByRole("tab", { name: "Victime" }).click();
    await expect(page.getByText("Grupa de vârstă cu cele mai multe victime: 65 de ani și peste. Știm vârsta pentru 27 din cele 37 de victime.")).toBeVisible();
    await page.getByRole("tab", { name: "Autori" }).click();
    await expect(page.getByText(/În 25 din cele 42 de cazuri în care știm relația/)).toBeVisible();
    await expect(page.getByRole("row", { name: /^Ordin de protecție emis anterior/ })).toContainText(/\d+/);
    // A shared link opens the same tab.
    await page.reload();
    await expect(page.getByRole("tab", { name: "Autori" })).toHaveAttribute("aria-selected", "true");
  });

  test("a month opens exactly the cases it counts", async ({ page }) => {
    await page.goto("/statistici?judet=cluj");
    await page.getByRole("link", { name: "ianuarie 2026: 2 cazuri. Vezi cazurile" }).click();
    await expect(page).toHaveURL(/\/cazuri\?judet=cluj&an=2026&luna=1$/);
    await expect(page.locator("#rezultate-titlu")).toHaveText("2 cazuri");
  });

  test("a county opens exactly the cases it counts", async ({ page }) => {
    await page.goto("/statistici?vezi=judete");
    await page.getByRole("link", { name: "Cluj: 6 cazuri. Vezi cazurile" }).click();
    await expect(page).toHaveURL(/\/cazuri\?judet=cluj&an=2026$/);
    await expect(page.locator("#rezultate-titlu")).toHaveText("6 cazuri");
  });

  test("every chart is also available as a table", async ({ page }) => {
    await page.goto("/statistici?an=2025");
    const table = page.getByRole("table", { name: "Cazuri pe luni" });
    await expect(table).toBeHidden();
    await page.getByRole("button", { name: "Vezi ca tabel" }).click();
    await expect(table.locator("tbody tr")).toHaveCount(12);
    await expect(table.locator("tfoot tr").first()).toHaveText("Total464841");
    await expect(table.locator("tfoot tr").last()).toHaveText(/^Până la 15 decembrie\*4645/);
    for (const [tab, name] of [
      ["Pe județe", "Cazuri pe județe"],
      ["Victime", "Vârsta victimelor"],
      ["Autori", "Relația autorului cu victima"],
    ]) {
      await page.getByRole("tab", { name: tab }).click();
      await page.getByRole("button", { name: "Vezi ca tabel" }).click();
      await expect(page.getByRole("table", { name })).toBeVisible();
    }
  });

  test("small groups are suppressed in a single county", async ({ page }) => {
    await page.goto("/statistici?judet=cluj&vezi=victime");
    await expect(page.getByRole("tabpanel").getByText("1–2", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/grupurile foarte mici nu au cifra exactă/)).toBeVisible();
    await page.getByRole("button", { name: "Vezi ca tabel" }).click();
    const values = await page.getByRole("table", { name: "Vârsta victimelor" }).locator("tbody tr td:nth-child(2)").allTextContents();
    expect(values.filter((v) => v === "1" || v === "2")).toEqual([]);
  });

  test("a county without cases says so", async ({ page }) => {
    await page.goto("/statistici?judet=covasna&vezi=victime");
    await expect(title(page)).toHaveText("Niciun caz în Covasna în 2026");
    await expect(page.getByText("Nu am documentat niciun caz.")).toBeVisible();
  });

  test("downloads aggregated CSV labelled as demo data", async ({ page }) => {
    await page.goto("/statistici");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /CSV/ }).click()]);
    expect(download.suggestedFilename()).toBe("femicid-ro-statistici-2026-demonstrativ.csv");
  });
});
