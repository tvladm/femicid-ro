import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { main, storageState } from "./helpers";

/** What a visitor writes on /contact reaches /admin/mesaje, and nothing else. */

const SENT = "Mesajul a fost trimis";

async function accessibilityProblems(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

async function write(page: Page, message: string, email = "") {
  await main(page).getByLabel("Mesajul tău").fill(message);
  await main(page).getByLabel("Adresa ta de e-mail").fill(email);
  await main(page).getByRole("button", { name: "Trimite mesajul" }).click();
}

test.describe("contact page", () => {
  test.use({ storageState: storageState("admin") });

  test("a visitor writes; an administrator reads, solves and deletes the message", async ({ page, browser }) => {
    const visitor = await browser.newContext({ storageState: undefined, extraHTTPHeaders: { "x-forwarded-for": "203.0.113.31" } });
    const contact = await visitor.newPage();
    await contact.goto("/contact");
    const field = main(contact).getByLabel("Mesajul tău");

    await main(contact).getByRole("button", { name: "Trimite mesajul" }).click();
    await expect(main(contact).getByText("Scrie mesajul.")).toBeVisible();
    await expect(field).toBeFocused();

    // A mistake in the address does not lose what was typed.
    const text = "Lipsește un caz fictiv.\nVezi https://ziar.fictiv.test/articol-de-proba";
    await write(contact, text, "ana@fictiv");
    await expect(main(contact).getByText("Verifică adresa de e-mail")).toBeVisible();
    await expect(main(contact).getByLabel("Adresa ta de e-mail")).toBeFocused();
    await expect(field).toHaveValue(text);
    expect(await accessibilityProblems(contact)).toEqual([]);

    // Neither does a lost connection.
    await main(contact).getByLabel("Adresa ta de e-mail").fill("ana+site@fictiv.test");
    await visitor.setOffline(true);
    await main(contact).getByRole("button", { name: "Trimite mesajul" }).click();
    await expect(main(contact).getByRole("alert")).toContainText("nu a putut fi trimis");
    await expect(field).toHaveValue(text);
    await visitor.setOffline(false);
    await main(contact).getByRole("button", { name: "Trimite mesajul" }).click();
    await expect(main(contact).getByRole("heading", { name: SENT })).toBeFocused();
    await expect(main(contact).getByText("ana+site@fictiv.test")).toBeVisible();
    expect(await accessibilityProblems(contact)).toEqual([]);
    expect(await visitor.cookies()).toEqual([]);
    await visitor.close();

    await page.goto("/admin");
    const nav = page.getByRole("navigation", { name: "Administrare" });
    await nav.getByRole("link", { name: "Mesaje 1 nou" }).click();
    await expect(page).toHaveURL("/admin/mesaje");
    const item = main(page).getByRole("listitem").filter({ hasText: "Lipsește un caz fictiv." });
    await expect(item).toHaveCount(1);
    await expect(item.getByRole("link", { name: "https://ziar.fictiv.test/articol-de-proba" })).toHaveAttribute("rel", "noopener noreferrer");
    await expect(item.getByRole("link", { name: "Răspunde" })).toHaveAttribute("href", /^mailto:ana%2Bsite@fictiv\.test\?subject=/);
    expect(await accessibilityProblems(page)).toEqual([]);

    await item.getByRole("button", { name: "Rezolvat" }).click();
    await expect(main(page).getByText("Niciun mesaj nou.")).toBeVisible();
    await expect(nav.getByRole("link", { name: "Mesaje", exact: true })).toBeVisible();

    await main(page).getByRole("link", { name: /Rezolvate/ }).click();
    // A double click does not delete by itself; "Renunță" gives the focus back.
    const remove = item.getByRole("button", { name: "Șterge", exact: true });
    await remove.dblclick();
    await expect(item.getByText("nu va mai putea fi recuperat")).toBeVisible();
    await item.getByRole("button", { name: "Renunță" }).click();
    await expect(remove).toBeFocused();
    await remove.click();
    await item.getByRole("button", { name: "Șterge definitiv" }).click();
    await expect(main(page).getByText("Niciun mesaj rezolvat.")).toBeVisible();

    await page.goto("/admin/jurnal");
    await expect(main(page).getByText("a șters un mesaj").first()).toBeVisible();
    await expect(main(page).getByText("Lipsește un caz fictiv.")).toHaveCount(0);
  });

  test("programs and floods are stopped", async ({ browser }) => {
    test.setTimeout(60_000);
    const visitor = await browser.newContext({ storageState: undefined, extraHTTPHeaders: { "x-forwarded-for": "203.0.113.32" } });
    const contact = await visitor.newPage();
    await contact.goto("/contact");
    // A program fills in every field, also the one that people do not see.
    await contact.locator("main:visible input[name=subject]").evaluate((input: HTMLInputElement) => (input.value = "https://reclama.fictiv.test"));
    await write(contact, "Reclamă fictivă");
    await expect(main(contact).getByRole("alert")).toContainText("nu a fost păstrat");

    for (let i = 1; i <= 10; i++) {
      await write(contact, `Mesaj fictiv ${i}`);
      await expect(main(contact).getByRole("heading", { name: SENT })).toBeVisible();
      await main(contact).getByRole("button", { name: "Scrie alt mesaj" }).click();
      await expect(main(contact).getByLabel("Mesajul tău")).toBeFocused();
    }
    await write(contact, "Mesaj fictiv 11");
    await expect(main(contact).getByRole("alert")).toContainText("prea multe mesaje");
    await visitor.close();
  });
});
