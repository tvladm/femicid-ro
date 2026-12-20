import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { totp } from "../helpers/totp";

export type Role = "admin" | "editor";
interface Account {
  email: string;
  password: string;
  secret: string;
  name: string;
}

/** Accounts created by scripts/e2e-admin-setup.ts. */
export function account(role: Role): Account {
  return JSON.parse(readFileSync("test-results/e2e-admin.json", "utf8"))[role];
}

export const storageState = (role: Role) => `test-results/.auth/${role}.json`;

/**
 * A code for a fresh 30-second step: avoids codes about to expire and the
 * step already used by the previous sign-in (authenticator codes may be
 * single-use).
 */
let lastStep = 0;
async function freshCode(secret: string): Promise<string> {
  for (;;) {
    const now = Date.now();
    const step = Math.floor(now / 30000);
    if (step !== lastStep && now % 30000 < 25000) {
      lastStep = step;
      return totp(secret, now);
    }
    await new Promise((r) => setTimeout(r, 30000 - (now % 30000) + 200));
  }
}

export async function signIn(page: Page, role: Role) {
  const a = account(role);
  await page.goto("/admin/conectare");
  await page.fill("main:visible #email", a.email);
  await page.fill("main:visible #password", a.password);
  await main(page).getByRole("button", { name: "Conectare" }).click();
  await page.waitForURL(/\/admin\/conectare\/verificare/);
  await page.fill("main:visible #code", await freshCode(a.secret));
  await main(page).getByRole("button", { name: "Verifică" }).click();
  await page.waitForURL(/\/admin$/);
}

/** The visible main region (routes stay mounted, hidden, via <Activity>). */
export const main = (page: Page) => page.locator("main:visible");

export async function expectMessage(page: Page, text: string | RegExp) {
  await expect(main(page).locator("[role=alert], [role=status]").filter({ hasText: text }).first()).toBeVisible();
}

export interface DraftInput {
  title: string;
  url: string;
  county?: string;
  incidentDate?: string;
}

/** Creates a draft through the form; returns the case page URL. */
export async function createDraft(page: Page, input: DraftInput): Promise<string> {
  await page.goto("/admin/cazuri/nou");
  const m = main(page);
  await m.locator("#article-url").fill(input.url);
  await m.locator("#article-title").fill(input.title);
  await m.locator("#article-publication").fill("Publicație Fictivă de Test");
  await m.locator("#article-date").fill("2026-12-18");
  await m.locator("#incidentDatePrecision").selectOption("day");
  await m.locator("#incidentDate").fill(input.incidentDate ?? "2026-12-17");
  await m.locator("#countyCode").selectOption(input.county ?? "CJ");
  await m.locator("#victimCount").fill("1");
  await m.getByRole("button", { name: "Creează ciorna" }).click();
  await page.waitForURL(/\/admin\/cazuri\/[0-9a-f-]{36}/);
  await expectMessage(page, /creat/i);
  return page.url().split("?")[0];
}

export const uniqueUrl = (slug: string) => `https://www.exemplu-fictiv.ro/stiri/${slug}-${Date.now()}`;
