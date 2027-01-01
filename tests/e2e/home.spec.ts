import { expect, test } from "@playwright/test";
import { CURRENT_YEAR, choosePeriod, clickCounty, interiorPoint, trackConsole } from "./helpers";

test.describe("homepage", () => {
  test("renders the map, summary and demo notice without console errors", async ({ page }) => {
    const consoleTracker = trackConsole(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Femicidul în România" })).toBeVisible();
    await expect(page.locator("path[data-county]")).toHaveCount(42);
    await expect(page.getByText("Versiune demonstrativă.").first()).toBeVisible();
    await expect(page.getByText("În 2026 am documentat 46 de cazuri de femicid în România.")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "ro");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await page.waitForLoadState("networkidle");
    consoleTracker.expectClean();
  });

  test("map and legend are large and fit the first screen", async ({ page }) => {
    await page.goto("/");
    const box = (await page.locator("svg[role=group]").boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(box.height / viewport.height).toBeGreaterThan(0.55);
    expect(box.width / viewport.width).toBeGreaterThan(0.5);
    const legend = (await page.locator("#dupa-harta-ro").boundingBox())!;
    expect(legend.y + legend.height).toBeLessThanOrEqual(viewport.height);
  });

  test("period selector updates the summary, colours and labels", async ({ page }) => {
    await page.goto("/");
    const bucharest = page.locator('path[data-county="B"]');
    const legend = page.getByLabel("Legenda hărții");
    await expect(bucharest).toHaveAttribute("aria-label", "București: 12 cazuri documentate în 2026");
    const neamt = page.locator('path[data-county="NT"]'); // 3 cases in 2026, one in 2024
    const fill2026 = await neamt.getAttribute("fill");
    await choosePeriod(page, "2024");
    await expect(page.getByText("În 2024 am documentat 41 de cazuri de femicid în România.")).toBeVisible();
    await expect(bucharest).toHaveAttribute("aria-label", "București: 7 cazuri documentate în 2024");
    await expect(neamt).toHaveAttribute("aria-label", "Neamț: 1 caz documentat în 2024");
    expect(await neamt.getAttribute("fill")).not.toBe(fill2026);
    await expect(page.locator('path[data-county="MH"]')).toHaveAttribute("fill", /url\(#/);
    await expect(legend.getByText("Fără acoperire")).toBeVisible();
    await choosePeriod(page, "Toți anii");
    await expect(page.getByText(`Din 2024 până în ${CURRENT_YEAR} am documentat 135 de cazuri de femicid în România.`)).toBeVisible();
    await expect(legend.getByText("Fără acoperire")).toHaveCount(0);
  });

  test("hover shows a tooltip with the county name and count", async ({ page }) => {
    await page.goto("/");
    const cluj = page.locator('path[data-county="CJ"]');
    await cluj.hover({ position: await interiorPoint(page, "CJ") });
    const tooltip = page.locator("div[aria-hidden=true].fixed").filter({ hasText: "Cluj" });
    await expect(tooltip).toContainText("6 cazuri documentate în 2026");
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

  test("a case links to one publication only", async ({ page }) => {
    await page.goto("/");
    await choosePeriod(page, "Toți anii");
    await page.getByRole("button", { name: /^București/ }).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator("ul.overflow-y-auto > li").first()).toBeVisible();
    await expect(dialog.getByRole("button", { name: /Alte \d+ surse|Încă o sursă/ })).toHaveCount(0);
  });

  test("recent cases are sorted newest first and open sources in a new tab", async ({ page }) => {
    await page.goto("/");
    const section = page.locator("section[aria-labelledby=recente-titlu]");
    const items = section.locator("ol > li");
    await expect(items).toHaveCount(6);
    const dates = await section.locator("ol > li time").evaluateAll((els) =>
      els.map((e) => e.getAttribute("datetime")!).filter((d) => d.length === 10),
    );
    expect([...dates].sort().reverse()).toEqual(dates);
    const [popup] = await Promise.all([page.waitForEvent("popup"), items.first().locator("a").first().click()]);
    await expect(popup.getByText("Articol fictiv — pagină demonstrativă")).toBeVisible();
    await expect(page).toHaveURL("/");
  });

  test("a recent case has its date on the left and its publication under the headline", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    const section = page.locator("section[aria-labelledby=recente-titlu]");
    await expect(section).not.toContainText("Actualizat la");
    const row = section.locator("ol > li").first();
    const link = row.getByRole("link");
    await expect(link).toHaveCount(1);
    const when = (await row.locator("time").boundingBox())!;
    const headline = (await link.getByRole("heading").boundingBox())!;
    const publication = (await link.locator("p").boundingBox())!;
    expect(headline.x).toBeGreaterThan(when.x + when.width);
    expect(Math.abs(publication.x - headline.x)).toBeLessThan(1);
    expect(publication.y).toBeGreaterThanOrEqual(headline.y + headline.height);
    const [popup] = await Promise.all([page.waitForEvent("popup"), link.locator("p").click()]);
    await expect(popup.getByText("Articol fictiv — pagină demonstrativă")).toBeVisible();
  });

  test("keyboard users can reach and open counties", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Alege un județ").focus();
    await page.keyboard.press("Tab"); // skip link
    await page.keyboard.press("Tab"); // first county
    const focused = page.locator("path[data-county]:focus");
    await expect(focused).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("county list offers a text alternative to the map", async ({ page }) => {
    await page.goto("/");
    const list = page.getByLabel("Alege un județ");
    await expect(list.locator("option")).toHaveCount(43);
    await expect(list.locator('option[value="CJ"]')).toHaveText("Cluj (6)");
    await list.selectOption("CJ");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Cluj" })).toBeVisible();
    await expect(dialog).toContainText("6 cazuri documentate în 2026");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(list).toBeFocused();
    await expect(list).toHaveValue("");
  });
});

test.describe("other pages", () => {
  for (const [path, heading] of [
    ["/cazuri", "Cazuri"],
    ["/statistici", "46 de cazuri în 2026"],
    ["/metodologie", "Cum numărăm cazurile"],
    ["/confidentialitate", "Ce date păstrăm"],
    ["/contact", "Scrie-ne"],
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
    await expect(page.getByRole("status")).toContainText("din 135 documentate");
    await expect(page.getByRole("button", { name: "Resetează filtrele" })).toBeVisible();
  });

  test("the old address of the methodology leads to the new page and section", async ({ page }) => {
    await page.goto("/despre#surse");
    await expect(page).toHaveURL("/metodologie#surse");
    // The section is a closed row; a link to it opens it.
    await expect(page.locator("details#surse")).toHaveAttribute("open", "");
  });

  test("the methodology shows the definition and the way to the site without a click", async ({ page }) => {
    await page.goto("/metodologie");
    const criteria = page.locator("section#femicid");
    await expect(criteria.getByRole("heading", { name: "Numărăm când autorul este" })).toBeVisible();
    await expect(criteria.getByText("tentativele la care victima a supraviețuit")).toBeVisible();
    const steps = page.locator("section#automatizare").getByRole("listitem");
    await expect(steps).toHaveCount(4);
    await expect(steps.last()).toContainText("Cazurile nu sunt citite de o persoană înainte să apară pe site");
    // The first step leads to the closed row that names the publications.
    await steps.first().getByRole("link", { name: "presa națională" }).click();
    await expect(page.locator("details#surse")).toHaveAttribute("open", "");
    await expect(page.getByText("Știri pe surse și Știrile ProTV")).toBeInViewport();
  });

  test("the menu stands in the middle of the page", async ({ page }) => {
    for (const width of [1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/metodologie");
      const menu = (await page.getByRole("navigation", { name: "Navigație principală", exact: true }).boundingBox())!;
      const home = (await page.getByRole("banner").getByRole("link", { name: /pagina principală/ }).boundingBox())!;
      const help = (await page.getByRole("banner").getByRole("link", { name: "Ai nevoie de ajutor?" }).boundingBox())!;
      const middle = await page.evaluate(() => document.documentElement.clientWidth / 2);
      expect(Math.abs(menu.x + menu.width / 2 - middle), `middle at ${width}px`).toBeLessThanOrEqual(1);
      expect(menu.x - (home.x + home.width), `gap at ${width}px`).toBeGreaterThanOrEqual(24);
      expect(help.x - (menu.x + menu.width), `gap at ${width}px`).toBeGreaterThanOrEqual(24);
    }
    await page.getByRole("banner").getByRole("link", { name: "Contact" }).click();
    await expect(page).toHaveURL("/contact");
    await expect(page.getByRole("heading", { level: 1, name: "Scrie-ne" })).toBeVisible();
  });

  test("the footer leads to the contact page, which sends nothing in the demonstration", async ({ page }) => {
    await page.goto("/statistici");
    const footer = page.getByRole("contentinfo");
    await expect(footer.getByText("Realizat de Vlad Tutunaru.")).toBeVisible();
    await footer.getByRole("link", { name: "Contact" }).click();
    await expect(page).toHaveURL("/contact");
    await expect(page.locator("main:visible").getByText("mesajele nu se trimit")).toBeVisible();
    await expect(page.locator("main:visible").getByLabel("Mesajul tău")).toBeDisabled();
    await expect(page.locator("main:visible").getByRole("button", { name: "Trimite mesajul" })).toBeDisabled();
  });

  test("help page offers the numbers of both countries and a quick exit", async ({ page }) => {
    await page.goto("/ajutor");
    await expect(page.locator('a[href="tel:112"]')).toBeVisible();
    const numbers = (country: string) => page.getByRole("region", { name: country }).getByRole("link", { name: /^Sună la/ });
    await expect(numbers("România")).toHaveText(["0800 500 333", "119"]);
    await expect(numbers("Republica Moldova")).toHaveText(["0 8008 8008", "116 111"]);
    // The number that is dialled is the one that is shown.
    for (const link of await page.locator('main:visible a[href^="tel:"]').all())
      expect(await link.getAttribute("href")).toBe(`tel:${(await link.innerText()).replace(/\s/g, "")}`);
    await expect(page.getByRole("button", { name: "Ieșire rapidă" })).toBeVisible();
  });

  test("unknown routes show a Romanian 404", async ({ page }) => {
    const response = await page.goto("/pagina-inexistenta");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Pagina nu a fost găsită" })).toBeVisible();
    await expect(page).toHaveTitle("Pagina nu a fost găsită — Femicid România");
  });
});
