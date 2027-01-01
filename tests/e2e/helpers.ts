import { expect, type Page } from "@playwright/test";

/** The year that the site takes as the current one: Romanian time. */
export const CURRENT_YEAR = new Intl.DateTimeFormat("en", { timeZone: "Europe/Bucharest", year: "numeric" }).format(new Date());

/** Collects console errors, warnings (incl. hydration) and page errors. */
export function trackConsole(page: Page) {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
  return {
    problems,
    expectClean: () => expect(problems, problems.join("\n")).toEqual([]),
  };
}

export async function clickCounty(page: Page, code: string) {
  const path = page.locator(`path[data-county="${code}"]`);
  await path.scrollIntoViewIfNeeded();
  // Bounding-box centres can fall outside concave counties, so click at the
  // label anchor (pole of inaccessibility), which is always inside.
  await path.click({ position: await interiorPoint(page, code) });
}

/**
 * Chooses the period of the map. The control is a row of segments, or a list
 * once there are more than four choices (every January adds a year).
 */
export async function choosePeriod(page: Page, label: string) {
  const segment = page.getByRole("radio", { name: label });
  if ((await segment.count()) > 0) await segment.click();
  else await page.getByLabel("Perioada afișată pe hartă").selectOption({ label });
}

/** A point inside the county (its label anchor), relative to the path's bounding box. */
export async function interiorPoint(page: Page, code: string) {
  return page.evaluate((c) => {
    const path = document.querySelector<SVGPathElement>(`path[data-county="${c}"]`)!;
    const svg = path.ownerSVGElement!;
    const label = [...svg.querySelectorAll("text")].find((t) => t.textContent === c)!;
    const lb = label.getBoundingClientRect();
    const pb = path.getBoundingClientRect();
    return { x: lb.left + lb.width / 2 - pb.left, y: lb.top + lb.height / 2 - pb.top };
  }, code);
}
