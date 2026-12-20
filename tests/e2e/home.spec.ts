import { expect, test } from "@playwright/test";
import { clickCounty, interiorPoint, trackConsole } from "./helpers";

test.describe("homepage", () => {
  test("renders the map, summary and demo notice without console errors", async ({ page }) => {
    const consoleTracker = trackConsole(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Femicidul în România" })).toBeVisible();
    await expect(page.locator("path[data-county]")).toHaveCount(42);
    await expect(page.getByText("Versiune demonstrativă.").first()).toBeVisible();
    await expect(page.getByText("În 2026, până în prezent, au fost documentate 46 de cazuri de femicid în România.")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "ro");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await page.waitForLoadState("networkidle");
    consoleTracker.expectClean();
  });

  test("map is large and centred", async ({ page }) => {
    await page.goto("/");
    const svg = page.locator("svg[role=group]");
    const box = (await svg.boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(box.height / viewport.height).toBeGreaterThan(0.55);
    const centre = box.x + box.width / 2;
    expect(Math.abs(centre - viewport.width / 2)).toBeLessThan(12);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  });

  test("period selector updates the summary, colours and labels", async ({ page }) => {
    await page.goto("/");
    const bucharest = page.locator('path[data-county="B"]');
    await expect(bucharest).toHaveAttribute("aria-label", "București: 12 cazuri documentate în 2026");
    const fill2026 = await bucharest.getAttribute("fill");
    await page.getByRole("radio", { name: "2024" }).click();
    await expect(page.getByText("În 2024 au fost documentate 41 de cazuri de femicid în România.")).toBeVisible();
    await expect(bucharest).toHaveAttribute("aria-label", "București: 7 cazuri documentate în 2024");
    expect(await bucharest.getAttribute("fill")).not.toBe(fill2026);
    await expect(page.locator('path[data-county="MH"]')).toHaveAttribute("fill", /url\(#/);
    await expect(page.getByText("Fără acoperire").first()).toBeVisible();
    await page.getByRole("radio", { name: "Toate perioadele" }).click();
    await expect(page.getByText("Din 2024 până în prezent au fost documentate 135 de cazuri de femicid în România.")).toBeVisible();
  });

  test("hover shows a tooltip with the county name and count", async ({ page }) => {
    await page.goto("/");
    const cluj = page.locator('path[data-county="CJ"]');
    await cluj.hover({ position: await interiorPoint(page, "CJ") });
    const tooltip = page.locator("div[aria-hidden=true].fixed").filter({ hasText: "Cluj" });
    await expect(tooltip).toContainText("6 cazuri documentate în 2026");
    await expect(tooltip).toContainText("Apasă pentru a vedea cazurile");
    await page.mouse.move(5, 5);
    await expect(tooltip).toHaveCount(0);
  });

  test("clicking a county opens an anchored popover inside the viewport", async ({ page }) => {
    await page.goto("/");
    await clickCounty(page, "CJ");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Cluj" })).toBeVisible();
    await expect(dialog).toContainText("6 cazuri documentate în 2026");
    await expect(dialog.locator("ul.overflow-y-auto > li")).toHaveCount(6);
    // No generic case identifiers.
    await expect(dialog).not.toContainText(/Cazul #|Caz nr\.|Victima \d/);

    const d = (await dialog.boundingBox())!;
    const c = (await page.locator('path[data-county="CJ"]').boundingBox())!;
    const vp = page.viewportSize()!;
    expect(d.x).toBeGreaterThanOrEqual(0);
    expect(d.y).toBeGreaterThanOrEqual(0);
    expect(d.x + d.width).toBeLessThanOrEqual(vp.width);
    expect(d.y + d.height).toBeLessThanOrEqual(vp.height);
    // Anchored beside the county, not centred like a modal.
    const gap = Math.min(Math.abs(d.x - (c.x + c.width)), Math.abs(c.x - (d.x + d.width)));
    expect(gap).toBeLessThan(40);

    const link = dialog.locator("a[target=_blank]").first();
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(dialog.getByRole("link", { name: /Vezi toate cazurile din Cluj/ })).toHaveAttribute(
      "href",
      "/cazuri?judet=cluj&an=2026",
    );
  });

  test("Escape closes the popover; another county updates it", async ({ page }) => {
    await page.goto("/");
    await clickCounty(page, "TM");
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Timiș" })).toBeVisible();
    await clickCounty(page, "SV");
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Suceava" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("popover of a county with many cases scrolls; empty county shows empty state", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /^București: 12 cazuri/ }).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("12 cazuri documentate în 2026");
    const list = dialog.locator("ul.overflow-y-auto");
    const scrollable = await list.evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(scrollable).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /^București/ })).toBeFocused();

    await clickCounty(page, "CV");
    await expect(page.getByRole("dialog")).toContainText("Nu există cazuri documentate pentru perioada selectată.");
  });

  test("multiple sources expand under a single case", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("radio", { name: "Toate perioadele" }).click();
    await page.getByRole("button", { name: /^București/ }).focus();
    await page.keyboard.press("Enter");
    const toggle = page.getByRole("dialog").getByRole("button", { name: /Alte \d surse|Încă o sursă/ }).first();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  test("recent cases are sorted newest first and open sources in a new tab", async ({ page }) => {
    await page.goto("/");
    const section = page.locator("section[aria-labelledby=recente-titlu]");
    const items = section.locator("ol > li");
    await expect(items).toHaveCount(8);
    const dates = await section.locator("ol > li time").evaluateAll((els) =>
      els.map((e) => e.getAttribute("datetime")!).filter((d) => d.length === 10),
    );
    expect([...dates].sort().reverse()).toEqual(dates);
    const [popup] = await Promise.all([page.waitForEvent("popup"), items.first().locator("a").first().click()]);
    await expect(popup.getByText("Articol fictiv — pagină demonstrativă")).toBeVisible();
    await expect(page).toHaveURL("/");
  });

  test("keyboard users can reach and open counties", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("radio", { name: "2026" }).focus();
    await page.keyboard.press("Tab"); // skip link
    await page.keyboard.press("Tab"); // first county
    const focused = page.locator("path[data-county]:focus");
    await expect(focused).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("county list offers a text alternative to the map", async ({ page }) => {
    await page.goto("/");
    await page.getByText("Vezi lista județelor").click();
    await page.locator("details").getByRole("button", { name: /^Ilfov/ }).click();
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Ilfov" })).toBeVisible();
  });
});

test.describe("other pages", () => {
  for (const [path, heading] of [
    ["/cazuri", "Cazuri"],
    ["/statistici", "Statistici"],
    ["/despre", "Despre proiect"],
    ["/ajutor", "Ai nevoie de ajutor?"],
  ] as const) {
    test(`${path} renders intentionally`, async ({ page }) => {
      const tracker = trackConsole(page);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      await page.waitForLoadState("networkidle");
      tracker.expectClean();
    });
  }

  test("archive opens with the filters from the map applied", async ({ page }) => {
    await page.goto("/cazuri?judet=cluj&an=2026");
    await expect(page.locator("#rezultate-titlu")).toHaveText("6 cazuri");
    await expect(page.getByLabel("Județ")).toHaveValue("CJ");
    await expect(page.getByLabel("An", { exact: true })).toHaveValue("2026");
    await expect(page.getByRole("button", { name: /Județ: Cluj/ })).toBeVisible();
  });

  test("help page offers emergency numbers and a quick exit", async ({ page }) => {
    await page.goto("/ajutor");
    await expect(page.locator('a[href="tel:112"]')).toBeVisible();
    await expect(page.getByRole("button", { name: "Ieșire rapidă" })).toBeVisible();
  });

  test("unknown routes show a Romanian 404", async ({ page }) => {
    const response = await page.goto("/pagina-inexistenta");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Pagina nu a fost găsită" })).toBeVisible();
  });
});
