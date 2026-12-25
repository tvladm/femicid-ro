/**
 * Pure rules of the AI duplicate check among published cases (owner's
 * choice, 25 December 2026): one request per county over the whole period,
 * plus one for the cases without a county, compared with the cases of the
 * same years. A group is skipped when none of its cases changed since its
 * last check. The model sees short labels (R1, R2…), never database ids.
 */

export interface PublishedCaseFacts {
  id: string;
  title: string;
  countyCode: string | null;
  incidentDate: string | null;
  locality: string | null;
  ages: (number | null)[];
  relationship: string | null;
  reportedOn: string | null;
  updatedAt: Date;
}

export interface DuplicateCheckTask {
  /** County code, or "unknown" for the cases without a county. */
  key: string;
  cases: PublishedCaseFacts[];
  /** Ids of the cases every group must include (the cases without a county). */
  focus: string[] | null;
}

export const UNKNOWN_COUNTY_KEY = "unknown";

function yearOf(c: PublishedCaseFacts): string | null {
  return (c.incidentDate ?? c.reportedOn)?.slice(0, 4) ?? null;
}

/** The requests to send: one per county with two or more cases, one for the cases without a county. */
export function planDuplicateChecks(cases: PublishedCaseFacts[], lastChecked: Map<string, Date>): { tasks: DuplicateCheckTask[]; unchanged: number } {
  const byCounty = new Map<string, PublishedCaseFacts[]>();
  const unknown: PublishedCaseFacts[] = [];
  for (const c of cases) {
    if (!c.countyCode) unknown.push(c);
    else byCounty.set(c.countyCode, [...(byCounty.get(c.countyCode) ?? []), c]);
  }
  const all: DuplicateCheckTask[] = [];
  for (const [key, list] of [...byCounty].sort(([a], [b]) => a.localeCompare(b))) {
    if (list.length >= 2) all.push({ key, cases: list, focus: null });
  }
  if (unknown.length) {
    const years = new Set(unknown.map(yearOf));
    const others = cases.filter((c) => c.countyCode && years.has(yearOf(c)));
    const list = [...unknown, ...others];
    if (list.length >= 2) all.push({ key: UNKNOWN_COUNTY_KEY, cases: list, focus: unknown.map((c) => c.id) });
  }
  const tasks = all.filter((t) => {
    const last = lastChecked.get(t.key);
    return !last || t.cases.some((c) => c.updatedAt > last);
  });
  return { tasks, unchanged: all.length - tasks.length };
}

/** Short labels for the model, and the way back to case ids. */
export function labelCases(cases: PublishedCaseFacts[]): { labelOf: Map<string, string>; idOf: Map<string, string> } {
  const labelOf = new Map<string, string>();
  const idOf = new Map<string, string>();
  cases.forEach((c, i) => {
    labelOf.set(c.id, `R${i + 1}`);
    idOf.set(`R${i + 1}`, c.id);
  });
  return { labelOf, idOf };
}

/**
 * Keeps only well-formed groups: known labels, each case in one group at
 * most, two or more cases, and at least one focus case when there is a focus.
 */
export function validGroups(
  groups: { ids: string[]; reason: string }[],
  idOf: Map<string, string>,
  focus: string[] | null,
): { caseIds: string[]; reason: string }[] {
  const used = new Set<string>();
  const out: { caseIds: string[]; reason: string }[] = [];
  for (const g of groups) {
    const caseIds = [...new Set(g.ids.map((label) => idOf.get(label.trim().toUpperCase())).filter((id): id is string => Boolean(id)))].filter(
      (id) => !used.has(id),
    );
    if (caseIds.length < 2) continue;
    if (focus && !caseIds.some((id) => focus.includes(id))) continue;
    caseIds.forEach((id) => used.add(id));
    out.push({ caseIds, reason: g.reason.trim().slice(0, 300) });
  }
  return out;
}

/** Case columns a merged duplicate may fill in when the kept case does not know them. */
export interface FillableFacts {
  county_code: string | null;
  locality: string | null;
  area_type: string | null;
  incident_date: string | null;
  incident_date_precision: string | null;
  perpetrator_relationship: string | null;
  previous_violence_reported: boolean | null;
  protection_order_issued: boolean | null;
  previous_threats_documented: boolean | null;
}

const AGREED: (keyof FillableFacts)[] = [
  "perpetrator_relationship",
  "previous_violence_reported",
  "protection_order_issued",
  "previous_threats_documented",
];

function agreed<T>(values: (T | null)[]): T | null {
  const known = values.filter((v): v is T => v !== null);
  return known.length && known.every((v) => v === known[0]) ? known[0] : null;
}

/**
 * Facts the kept case lacks and every merged case that states them agrees
 * on. A locality or area type is taken only from cases in the same county.
 * Unknown stays unknown when they disagree.
 */
export function missingFacts(keeper: FillableFacts, others: FillableFacts[]): Partial<FillableFacts> {
  const out: Partial<FillableFacts> = {};
  const county = keeper.county_code ?? agreed(others.map((o) => o.county_code));
  if (!keeper.county_code && county) out.county_code = county;
  const sameCounty = others.filter((o) => county && o.county_code === county);
  for (const field of ["locality", "area_type"] as const) {
    if (keeper[field] === null) {
      const v = agreed(sameCounty.map((o) => o[field]));
      if (v !== null) out[field] = v;
    }
  }
  if (keeper.incident_date === null) {
    const v = agreed(others.map((o) => (o.incident_date ? `${o.incident_date}|${o.incident_date_precision}` : null)));
    if (v) {
      const [date, precision] = v.split("|");
      out.incident_date = date;
      out.incident_date_precision = precision;
    }
  }
  for (const field of AGREED) {
    if (keeper[field] === null) {
      const v = agreed(others.map((o) => o[field] as string | boolean | null));
      if (v !== null) (out as Record<string, unknown>)[field] = v;
    }
  }
  return out;
}
