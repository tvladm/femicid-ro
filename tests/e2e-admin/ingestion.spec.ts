import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { expectMessage, main, storageState } from "./helpers";

/**
 * Discovery and review against the fictional local news site
 * (tests/fixtures/news-site.ts). Runs serially: each step builds on the last.
 */
test.describe.configure({ mode: "serial" });
test.use({ storageState: storageState("admin") });

const MAIN_TITLE = "Știre fictivă: O femeie de 34 de ani a fost ucisă de fostul soț în comuna Valea Fictivă";
const DUP_URL = "https://ziar.fictiv.test/actualitate/valea-fictiva";

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).include("body").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 5).join(", ")}`);
}

test("an administrator adds a feed and synchronizes", async ({ page }) => {
  await page.goto("/admin/surse/noua");
  const m = main(page);
  await m.locator("#name").fill("Gazeta Fictivă");
  await m.locator("#feedUrl").fill("https://stiri.fictiv.test/feed.xml");
  // A source can only be enabled once the publisher's terms are confirmed.
  await m.getByLabel("Activă").check();
  await m.getByRole("button", { name: "Adaugă sursa" }).click();
  await expect(m.getByText("Confirmați că ați verificat condițiile de utilizare", { exact: false })).toBeVisible();
  await m.getByLabel(/Am verificat condițiile de utilizare/).check();
  await m.getByRole("button", { name: "Adaugă sursa" }).click();
  await page.waitForURL(/\/admin\/surse\?mesaj=adaugata/);
  await expectMessage(page, "Sursa a fost adăugată.");

  await page.goto("/admin/sincronizare");
  await main(page).getByRole("button", { name: "Sincronizează acum" }).click();
  await expectMessage(page, /articole noi în coadă: 4; articole analizate: 4/);
  await expect(main(page).getByText("Dezactivată: nu este configurat un furnizor AI")).toBeVisible();
});

test("the review queue shows the analysis with evidence, and approving creates a draft", async ({ page }) => {
  await page.goto("/admin/candidati");
  const m = main(page);
  // The page blocked by robots.txt is listed with its feed headline (analysed from title and summary only).
  await expect(m.getByRole("link", { name: "Știre fictivă: Femeie ucisă, pagină interzisă de robots.txt" })).toBeVisible();
  await m.getByRole("link", { name: MAIN_TITLE }).click();
  await page.waitForURL(/\/admin\/candidati\/[0-9a-f-]{36}$/);

  await expect(m.getByText("Rezultat automat, neverificat.")).toBeVisible();
  await expect(m.getByText("Reguli automate (fără AI)")).toBeVisible();
  await expect(m.locator("dd").filter({ hasText: "Suceava" }).first()).toBeVisible();
  await expect(m.getByText("Femeia obținuse un ordin de protecție", { exact: false }).first()).toBeVisible();
  expect(await axe(page)).toEqual([]);

  // The form is prefilled from the analysis; the editor confirms.
  await expect(m.locator("#countyCode")).toHaveValue("SV");
  await expect(m.locator("#article-publication")).toHaveValue("Gazeta Fictivă");
  await expect(m.locator("#perpetratorRelationship")).toHaveValue("former_husband");
  await m.getByRole("button", { name: "Creează ciorna din articol" }).click();
  await page.waitForURL(/\/admin\/cazuri\/[0-9a-f-]{36}\?mesaj=creat$/);
  await expectMessage(page, "Ciorna a fost creată.");
  await expect(main(page).getByText("Ciornă").first()).toBeVisible();
});

test("rejecting purges the analysis", async ({ page }) => {
  // An attempt is a weak signal: it is listed apart from the main review list.
  await page.goto("/admin/candidati");
  await expect(main(page).getByRole("link", { name: /Femeie înjunghiată de partener/ })).toHaveCount(0);
  await page.goto("/admin/candidati?statut=weak");
  await main(page).getByRole("link", { name: /Femeie înjunghiată de partener/ }).click();
  const m = main(page);
  await m.getByRole("button", { name: "Respinge articolul" }).click();
  await m.locator("#reasonPreset").selectOption("Tentativă, nu omor consumat.");
  await m.getByRole("button", { name: "Confirmă respingerea" }).click();
  await expectMessage(page, "Respins: Tentativă, nu omor consumat.");
  await expect(m.getByText("Analiză automată")).toHaveCount(0);
});

test("one click approves and publishes an incident, then the next article opens", async ({ page }) => {
  const title = "Știre fictivă: Femeie ucisă, pagină interzisă de robots.txt";
  await page.goto("/admin/candidati");
  await main(page).getByRole("link", { name: title }).click();
  await page.waitForURL(/\/admin\/candidati\/[0-9a-f-]{36}$/);
  const m = main(page);
  await expect(m.getByRole("heading", { name: "Incident" })).toBeVisible();
  await expect(m.getByText("Județul nu este menționat", { exact: false })).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await m.getByRole("button", { name: "Aprobă și publică" }).click();
  await page.waitForURL(/\/admin\/candidati\/[0-9a-f-]{36}\?mesaj=publicat&caz=/);
  await expectMessage(page, "Cazul a fost publicat.");
  // The next article to review is the other pending one.
  await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("Știre fictivă: Crimă într-un sat inventat, anchetă în desfășurare");

  // The case is on the public site, under the original headline.
  await page.goto("/cazuri");
  await expect(page.locator("main:visible").getByText(title).first()).toBeVisible();
});

test("a manually imported report of the same incident is flagged and associated", async ({ page }) => {
  await page.goto("/admin/import");
  const m = main(page);
  await m.locator("#url").fill(DUP_URL);
  await m.getByRole("button", { name: "Importă articolul" }).click();
  await page.waitForURL(/\/admin\/candidati\/[0-9a-f-]{36}\?mesaj=importat$/);
  await expect(m.getByText("Probabil duplicat").first()).toBeVisible();
  await expect(m.locator("#caseId")).not.toHaveValue("");
  await m.getByRole("button", { name: "Adaugă ca sursă la caz" }).click();
  await page.waitForURL(/\/admin\/cazuri\/[0-9a-f-]{36}\?mesaj=sursa-adaugata$/);
  await expectMessage(page, "Articolul descoperit a fost adăugat ca sursă a acestui caz.");
  await expect(main(page).getByText("Ziarul Inventat").first()).toBeVisible();

  // Importing the same URL again does not create a second record.
  await page.goto("/admin/import");
  await main(page).locator("#url").fill(DUP_URL);
  await main(page).getByRole("button", { name: "Importă articolul" }).click();
  await expectMessage(page, "Acest articol este deja înregistrat ca sursă a unui caz.");
});

test("cases on the list of Stop Femicidelor go on the site from the import page", async ({ page }) => {
  const paste = async (text: string) => {
    await page.goto("/admin/import");
    const m = main(page);
    await m.locator("#urls").fill(text);
    await m.getByLabel(/Sunt cazuri de pe lista Stop Femicidelor/).check();
    await m.getByRole("button", { name: "Adaugă în coadă" }).click();
  };
  await page.goto("/admin/import");
  expect(await axe(page)).toEqual([]);

  // A draft until now: its article is recorded, so the case is published at once.
  await paste(`${DUP_URL}\nhttps://ziar.fictiv.test/actualitate/caz-de-pe-lista`);
  await expectMessage(page, "1 caz a fost pus pe site. 1 articol a fost adăugat în coadă, pentru următoarea sincronizare.");
  await page.goto("/cazuri");
  await expect(page.locator("main:visible").getByText(MAIN_TITLE).first()).toBeVisible();

  await paste(DUP_URL);
  await expectMessage(page, "1 caz era deja pe site.");
});
