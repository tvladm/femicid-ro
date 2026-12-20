/**
 * Romanian quantity grammar.
 *
 * Romanian inserts the preposition "de" between a number and a plural noun
 * when the last two digits of the number are 00 or 20–99 (for numbers ≥ 20):
 *   1 caz · 2 cazuri · 19 cazuri · 20 de cazuri · 101 cazuri · 120 de cazuri
 */

export interface NounForms {
  /** Singular form, e.g. "caz". */
  one: string;
  /** Plural form, e.g. "cazuri". */
  many: string;
}

export const CASE_NOUN: NounForms = { one: "caz", many: "cazuri" };
export const SOURCE_NOUN: NounForms = { one: "sursă", many: "surse" };
export const VICTIM_NOUN: NounForms = { one: "victimă", many: "victime" };

/** Whether "de" is required between `n` and a plural noun. */
export function needsDe(n: number): boolean {
  const abs = Math.abs(Math.trunc(n));
  if (abs < 20) return false;
  const lastTwo = abs % 100;
  return lastTwo === 0 || lastTwo >= 20;
}

/** "1 caz", "2 cazuri", "20 de cazuri". */
export function formatQuantity(n: number, noun: NounForms): string {
  return `${formatNumber(n)} ${quantityNoun(n, noun)}`;
}

/** The noun part only, including "de" when required: "caz", "cazuri", "de cazuri". */
export function quantityNoun(n: number, noun: NounForms): string {
  if (n === 1) return noun.one;
  return needsDe(n) ? `de ${noun.many}` : noun.many;
}

/** Romanian number formatting with a non-breaking thousands separator ("1.250"). */
export function formatNumber(n: number): string {
  return new Intl.NumberFormat("ro-RO", { useGrouping: true }).format(n);
}
