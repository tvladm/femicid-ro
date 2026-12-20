import { test as setup } from "@playwright/test";
import { signIn, storageState } from "./helpers";

for (const role of ["admin", "editor"] as const) {
  setup(`sign in as ${role}`, async ({ page }) => {
    await signIn(page, role);
    await page.context().storageState({ path: storageState(role) });
  });
}
