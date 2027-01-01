import { readFile } from "node:fs/promises";
import { expect, test, type Browser } from "@playwright/test";
import { createDraft, expectMessage, main, storageState, uniqueUrl } from "./helpers";

test.use({ storageState: storageState("admin") });

async function publicArchiveShows(browser: Browser, query: string, title: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`/cazuri?q=${encodeURIComponent(query)}`);
  const shown = (await page.locator("main:visible").innerText()).includes(title);
  await context.close();
  return shown;
}

test.describe("editorial workflow", () => {
  test("the list of cases can be downloaded in one file", async ({ page }) => {
    await page.goto("/admin/cazuri");
    const [download] = await Promise.all([page.waitForEvent("download"), main(page).getByRole("link", { name: "Descarcă lista (CSV)" }).click()]);
    expect(download.suggestedFilename()).toBe("femicid-lista-verificare.csv");
    expect(await readFile(await download.path(), "utf8")).toMatch(/^\uFEFFtip,statut,[^]*\r\ncaz,Publicat,/);
    const response = await page.request.get("/admin/cazuri/descarca");
    expect(response.headers()["cache-control"]).toContain("no-store");
  });

  test("invalid input is rejected without losing what was typed", async ({ page }) => {
    await page.goto("/admin/cazuri/nou");
    const m = main(page);
    await m.locator("#article-url").fill("javascript:alert(1)");
    await m.locator("#article-title").fill("Caz fictiv: test de validare e2e");
    await m.getByRole("button", { name: "Creează ciorna" }).click();
    await expect(m.locator("#article-url-desc")).toBeVisible();
    await expect(m.locator("#article-title")).toHaveValue("Caz fictiv: test de validare e2e");
    await expect(page).toHaveURL(/\/admin\/cazuri\/nou$/);
  });

  test("draft → review → published appears on the public site; unpublishing removes it", async ({ page, browser }) => {
    const marker = `e2e${Date.now()}`;
    const title = `Caz fictiv: publicare ${marker}`;
    const caseUrl = await createDraft(page, { title, url: uniqueUrl("publicare") });
    const m = main(page);

    // Drafts are never public.
    expect(await publicArchiveShows(browser, marker, title)).toBe(false);

    await m.locator("button[value=submit]").click();
    await expectMessage(page, "Cazul a fost trimis la verificare.");

    // Publication requires the classification "meets criteria".
    await expect(m.getByText("Doar cazurile care îndeplinesc criteriile publicate pot fi publicate.").first()).toBeVisible();
    await m.locator("#classificationStatus").selectOption("meets_criteria");
    await m.getByRole("button", { name: "Salvează modificările" }).click();
    await expectMessage(page, "Modificările au fost salvate.");

    await m.locator("button[value=publish]").click();
    await expectMessage(page, /Cazul a fost publicat/);
    await expect.poll(() => publicArchiveShows(browser, marker, title)).toBe(true);

    await m.getByRole("button", { name: "Retrage de pe site…" }).click();
    await m.locator("#reason").fill("Test e2e: verificare suplimentară");
    await m.getByRole("button", { name: "Confirmă retragerea" }).click();
    await expectMessage(page, "Cazul a fost retras de pe site.");
    await expect.poll(() => publicArchiveShows(browser, marker, title)).toBe(false);

    // Every step is in the case history and the audit log.
    await page.reload();
    const history = await main(page).locator("#istoric").innerText();
    for (const step of ["a creat cazul", "a trimis cazul la verificare", "a publicat cazul", "a retras cazul de pe site"]) expect(history).toContain(step);
    await page.goto("/admin/jurnal");
    const entry = main(page).locator("li", { has: page.locator(`a[href="${new URL(caseUrl).pathname}"]`) }).first();
    await expect(entry).toContainText("a retras cazul de pe site");
    await expect(entry).toContainText("Motiv: Test e2e: verificare suplimentară");
  });

  test("the same article cannot be attached to two cases", async ({ page }) => {
    const url = uniqueUrl("duplicat");
    const first = await createDraft(page, { title: "Caz fictiv: prima sursă", url });
    await createDraft(page, { title: "Caz fictiv: al doilea caz", url: uniqueUrl("alt") });
    const m = main(page);
    await m.locator("summary", { hasText: "Adaugă o sursă" }).click();
    await m.locator("#new-article-url").fill(url + "?utm_source=test");
    await m.locator("#new-article-title").fill("Caz fictiv: aceeași sursă");
    await m.locator("#new-article-publication").fill("Publicație Fictivă");
    await m.locator("#new-article-date").fill("2026-12-19");
    await m.getByRole("button", { name: "Adaugă sursa" }).click();
    await expect(m.locator(`a[href="${new URL(first).pathname}"]`).first()).toBeVisible();
  });

  test("duplicates can be merged; the duplicate is kept as merged", async ({ page }) => {
    const keep = await createDraft(page, { title: "Caz fictiv: de păstrat", url: uniqueUrl("pastrat"), county: "SV", incidentDate: "2026-11-03" });
    const duplicate = await createDraft(page, { title: "Caz fictiv: duplicat", url: uniqueUrl("duplicat-unire"), county: "SV", incidentDate: "2026-11-04" });
    const keepId = new URL(keep).pathname.split("/").pop()!;
    const m = main(page);
    await expect(m.locator("#duplicate").getByText(keepId)).toBeVisible();
    await m.locator("#targetId").fill(keepId);
    await m.getByLabel("Confirm că este același incident").check();
    await m.getByRole("button", { name: "Unește cazurile" }).click();
    await page.waitForURL(keep + "?mesaj=unit");
    await expectMessage(page, /unite/i);
    await expect(main(page).locator("#surse")).toContainText("Caz fictiv: duplicat");

    await page.goto(duplicate);
    await expect(main(page).getByText("Unit cu alt caz").first()).toBeVisible();

    // A wrong merge can be undone: the case gets its article and its status back.
    await main(page).getByRole("button", { name: "Separă cazurile" }).click();
    await page.waitForURL(duplicate + "?mesaj=separat");
    await expectMessage(page, /separate/i);
    await expect(main(page).locator("#surse")).toContainText("Caz fictiv: duplicat");
    await page.goto(keep);
    await expect(main(page).locator("#surse")).not.toContainText("Caz fictiv: duplicat");
  });

  test("a never-published draft can be deleted", async ({ page }) => {
    await createDraft(page, { title: "Caz fictiv: de șters", url: uniqueUrl("sters") });
    const m = main(page);
    await m.locator("#stergere").getByLabel("Confirm ștergerea definitivă a ciornei").check();
    await m.locator("#stergere").getByRole("button").click();
    await page.waitForURL(/\/admin\/cazuri\?mesaj=sters|\/admin\/cazuri$/);
    await expectMessage(page, "Ciorna a fost ștearsă.");
  });
});
