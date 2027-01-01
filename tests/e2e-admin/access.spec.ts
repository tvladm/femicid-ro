import { expect, test } from "@playwright/test";
import { account, main, signIn, storageState } from "./helpers";

test.describe("access control", () => {
  test("signed-out visitors are sent to the sign-in page, which is not cached or indexed", async ({ page }) => {
    for (const path of ["/admin", "/admin/cazuri", "/admin/cazuri/descarca", "/admin/setari", "/admin/jurnal", "/admin/mesaje"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/admin\/conectare$/);
    }
    const response = await page.request.get("/admin/conectare");
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["x-robots-tag"]).toContain("noindex");
  });

  test("public pages never set cookies, and the admin cookie is limited to /admin", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    for (const path of ["/", "/cazuri", "/statistici", "/contact", "/ajutor"]) {
      const response = await page.goto(path);
      expect(response?.headers()["set-cookie"]).toBeUndefined();
    }
    expect(await context.cookies()).toEqual([]);
    await context.close();

    const signedIn = await browser.newContext({ storageState: storageState("admin") });
    const cookies = await signedIn.cookies();
    expect(cookies.length).toBeGreaterThan(0);
    for (const c of cookies) {
      expect(c.path).toBe("/admin");
      expect(c.httpOnly).toBe(true);
    }
    await signedIn.close();
  });

  test("a wrong password gives a generic error", async ({ page }) => {
    await page.goto("/admin/conectare");
    await page.fill("main:visible #email", account("editor").email);
    await page.fill("main:visible #password", "parola-gresita-123A");
    await main(page).getByRole("button", { name: "Conectare" }).click();
    await expect(main(page).locator("form [role=alert]")).toContainText("Adresa de e-mail sau parola nu este corectă");
    await expect(page).toHaveURL(/\/admin\/conectare$/);
  });

  test("a password alone is not enough: the authenticator step is required", async ({ page }) => {
    const a = account("editor");
    await page.goto("/admin/conectare");
    await page.fill("main:visible #email", a.email);
    await page.fill("main:visible #password", a.password);
    await main(page).getByRole("button", { name: "Conectare" }).click();
    await page.waitForURL(/\/admin\/conectare\/verificare/);
    await page.goto("/admin/cazuri");
    await expect(page).toHaveURL(/\/admin\/conectare\/verificare/);
    await main(page).locator("#code").fill("000000");
    await main(page).getByRole("button", { name: "Verifică" }).click();
    await expect(main(page).locator("form [role=alert]")).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/conectare\/verificare/);
  });

  test("signing out ends the session", async ({ page }) => {
    await signIn(page, "editor");
    await page.getByRole("button", { name: "Deconectare" }).click();
    await page.waitForURL(/\/admin\/conectare$/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/conectare$/);
  });

  test("repeated sign-in attempts for one address are rate-limited, for that visitor only", async ({ page }) => {
    await page.goto("/admin/conectare");
    const m = main(page);
    await m.locator("#email").fill("inexistent@femicid.test");
    let message = "";
    for (let i = 0; i < 10 && !message.includes("Prea multe încercări"); i++) {
      await m.locator("#password").fill(`parola-gresita-${i}A`);
      await m.getByRole("button", { name: "Conectare" }).click();
      await expect(m.locator("form [role=alert]")).toBeVisible();
      await expect(m.getByRole("button", { name: "Conectare" })).toBeEnabled();
      message = (await m.locator("form [role=alert]").textContent()) ?? "";
    }
    expect(message).toContain("Prea multe încercări");

    // Somebody who knows the address cannot keep its owner out.
    await page.setExtraHTTPHeaders({ "x-forwarded-for": "203.0.113.20" });
    await m.locator("#password").fill("parola-gresita-Z9");
    await m.getByRole("button", { name: "Conectare" }).click();
    await expect(m.locator("form [role=alert]")).toContainText("nu este corectă");
  });
});

test.describe("roles", () => {
  test.use({ storageState: storageState("editor") });

  test("editors cannot open administrator pages", async ({ page }) => {
    await page.goto("/admin");
    const nav = page.getByRole("navigation", { name: /administrare/i });
    await expect(nav.getByRole("link", { name: "Cazuri" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Setări" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Administratori" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Articole" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Surse" })).toHaveCount(0);
    for (const path of ["/admin/setari", "/admin/administratori", "/admin/surse", "/admin/surse/noua", "/admin/surse/catalog", "/admin/cautare-istorica"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/admin\/acces-refuzat$/);
    }
  });
});
