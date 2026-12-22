"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { activeFilterCount, isValidDay, type ArchiveFilters } from "@/lib/archive/filters";
import { AGE_GROUPS, AREAS, RELATIONSHIPS } from "@/lib/classification/categories";
import { ROMANIAN_MONTHS } from "@/lib/formatting/dates";
import { COUNTIES_BY_NAME } from "@/lib/geography/counties";

interface ArchiveFiltersPanelProps {
  filters: ArchiveFilters;
  /** Years with data, ascending. */
  years: number[];
  minDate: string;
  maxDate: string;
  onChange: (patch: Partial<ArchiveFilters>) => void;
  onReset: () => void;
}

const ALL = "";

export function ArchiveFiltersPanel({ filters, years, minDate, maxDate, onChange, onReset }: ArchiveFiltersPanelProps) {
  const count = activeFilterCount(filters);
  const moreId = useId();
  // The less common filters stay folded away until needed; they open by themselves when one of them comes into use
  // (for example from a shared link or a statistics page link).
  const moreCount = [filters.from, filters.to, filters.age, filters.relationship, filters.area].filter((v) => v !== null).length;
  const [moreShown, setMoreShown] = useState(moreCount > 0);
  const [seenCount, setSeenCount] = useState(moreCount);
  if (moreCount !== seenCount) {
    setSeenCount(moreCount);
    if (moreCount > seenCount) setMoreShown(true);
  }

  return (
    <div className="border-t border-line pt-5 lg:sticky lg:top-[calc(var(--header-height)+1.5rem)] lg:border-t-0 lg:pt-0">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-[0.8125rem] font-medium tracking-[0.06em] text-ink-2 uppercase">Filtre</h2>
        {count > 0 && (
          <button
            type="button"
            onClick={onReset}
            className="text-[0.875rem] font-medium text-burgundy underline-offset-4 hover:text-burgundy-dark hover:underline"
          >
            Resetează filtrele
          </button>
        )}
      </div>

      <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-1">
        <FilterSelect
          label="Județ"
          value={filters.county ?? ALL}
          onChange={(v) => onChange({ county: (v || null) as ArchiveFilters["county"] })}
        >
          <option value={ALL}>Toate județele</option>
          {COUNTIES_BY_NAME.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </FilterSelect>

        <div className="grid grid-cols-2 gap-3">
          <FilterSelect
            label="An"
            value={filters.year === null ? ALL : String(filters.year)}
            onChange={(v) => onChange({ year: v ? Number(v) : null })}
          >
            <option value={ALL}>Toți anii</option>
            {[...years].reverse().map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect
            label="Luna"
            value={filters.month === null ? ALL : String(filters.month)}
            onChange={(v) => onChange({ month: v ? Number(v) : null })}
          >
            <option value={ALL}>Toate</option>
            {ROMANIAN_MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </FilterSelect>
        </div>

      </div>

      <button
        type="button"
        aria-expanded={moreShown}
        aria-controls={moreId}
        onClick={() => setMoreShown((v) => !v)}
        className="mt-5 inline-flex items-center gap-1.5 text-[0.875rem] font-medium text-ink-2 hover:text-ink"
      >
        Mai multe filtre
        {moreCount > 0 && <span className="tabular text-burgundy">({moreCount})</span>}
        <ChevronDown
          size={15}
          strokeWidth={1.75}
          aria-hidden
          className={`transition-transform ${moreShown ? "rotate-180" : ""}`}
        />
      </button>

      <div id={moreId} hidden={!moreShown} className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-1">
        <fieldset className="sm:col-span-2 lg:col-span-1">
          <legend className="text-[0.875rem] font-medium text-ink">Data incidentului</legend>
          <div className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-1 lg:gap-2.5">
            <DateInput
              label="De la"
              value={filters.from}
              min={minDate}
              max={filters.to ?? maxDate}
              onChange={(from) => onChange({ from })}
            />
            <DateInput
              label="Până la"
              value={filters.to}
              min={filters.from ?? minDate}
              max={maxDate}
              onChange={(to) => onChange({ to })}
            />
          </div>
          <p className="mt-1.5 text-[0.8125rem] leading-snug text-muted">
            Intervalul folosește doar data incidentului, nu data publicării.
          </p>
        </fieldset>

        <FilterSelect
          label="Vârsta victimei"
          value={filters.age ?? ALL}
          onChange={(v) => onChange({ age: (v || null) as ArchiveFilters["age"] })}
        >
          <option value={ALL}>Toate vârstele</option>
          {AGE_GROUPS.map((g) => (
            <option key={g.key} value={g.key}>
              {g.label}
            </option>
          ))}
        </FilterSelect>

        <FilterSelect
          label="Relația cu autorul"
          value={filters.relationship ?? ALL}
          onChange={(v) => onChange({ relationship: (v || null) as ArchiveFilters["relationship"] })}
        >
          <option value={ALL}>Toate relațiile</option>
          {RELATIONSHIPS.map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
            </option>
          ))}
        </FilterSelect>

        <FilterSelect
          label="Mediu de rezidență"
          value={filters.area ?? ALL}
          onChange={(v) => onChange({ area: (v || null) as ArchiveFilters["area"] })}
        >
          <option value={ALL}>Urban și rural</option>
          {AREAS.map((a) => (
            <option key={a.key} value={a.key}>
              {a.key === "unknown" ? a.label : a.label.replace("Mediu ", "")}
            </option>
          ))}
        </FilterSelect>
      </div>

      <p className="mt-6 border-t border-line pt-4 text-[0.8125rem] leading-relaxed text-muted">
        Clasificările reflectă informațiile raportate public. Când o informație nu este raportată, cazul apare la „Informație
        indisponibilă”, nu ca răspuns negativ.
      </p>
    </div>
  );
}

const CONTROL =
  "h-11 w-full rounded-sm border border-line-strong bg-surface text-[0.9375rem] text-ink hover:border-ink-2 focus:border-ink-2";

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-[0.875rem] font-medium text-ink">
        {label}
      </label>
      <div className="relative mt-2">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${CONTROL} appearance-none truncate pr-9 pl-3 ${value ? "font-medium" : ""}`}
        >
          {children}
        </select>
        <ChevronDown
          size={16}
          strokeWidth={1.75}
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted"
        />
      </div>
    </div>
  );
}

function DateInput({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: string | null;
  min: string;
  max: string;
  onChange: (value: string | null) => void;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-[0.8125rem] text-ink-2">
        {label}
      </label>
      <input
        id={id}
        type="date"
        lang="ro"
        value={value ?? ""}
        min={min}
        max={max}
        onChange={(e) => {
          const v = e.target.value;
          // Ignore partially typed dates; apply only complete, valid days.
          if (v === "") onChange(null);
          else if (isValidDay(v)) onChange(v);
        }}
        className={`${CONTROL} mt-1 px-2.5 tabular`}
      />
    </div>
  );
}
