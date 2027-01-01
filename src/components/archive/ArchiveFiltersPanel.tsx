"use client";

import { useId, type ReactNode } from "react";
import { PillSelect } from "@/components/ui/PillSelect";
import { isValidDay, type ArchiveFilters } from "@/lib/archive/filters";
import { AGE_GROUPS, AREAS, RELATIONSHIPS } from "@/lib/classification/categories";
import { ROMANIAN_MONTHS } from "@/lib/formatting/dates";
import { capitalize } from "@/lib/formatting/text";
import { COUNTRIES } from "@/lib/geography/countries";

interface FilterProps {
  filters: ArchiveFilters;
  onChange: (patch: Partial<ArchiveFilters>) => void;
}

const ALL = "";

/** County and year: the two filters that are always in view. */
export function MainFilters({ filters, years, onChange }: FilterProps & { /** Ascending. */ years: number[] }) {
  const { noun, regions } = COUNTRIES[filters.country];
  // The map offers the current year before its first case.
  const offered = filters.year === null || years.includes(filters.year) ? years : [...years, filters.year].sort((a, b) => a - b);
  return (
    <>
      <FilterSelect
        label={capitalize(noun.one)}
        value={filters.county ?? ALL}
        options={[[ALL, `Toate ${noun.theMany}`], ...regions.map((r): Option => [r.code, r.name])]}
        onChange={(v) => onChange({ county: (v || null) as ArchiveFilters["county"] })}
      />
      <FilterSelect
        label="An"
        value={filters.year === null ? ALL : String(filters.year)}
        options={[[ALL, "Toți anii"], ...[...offered].reverse().map((y): Option => [String(y), String(y)])]}
        onChange={(v) => onChange({ year: v ? Number(v) : null })}
      />
    </>
  );
}

/** The less common filters; the ones in use are also listed above the results (`activeFilterTags`). */
export function MoreFilters({ filters, minDate, maxDate, onChange }: FilterProps & { minDate: string; maxDate: string }) {
  return (
    <div className="rounded-box bg-wash p-5 md:p-7">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <FilterSelect
          label="Luna"
          value={filters.month === null ? ALL : String(filters.month)}
          options={[[ALL, "Toate lunile"], ...ROMANIAN_MONTHS.map((m, i): Option => [String(i + 1), capitalize(m)])]}
          onChange={(v) => onChange({ month: v ? Number(v) : null })}
        />
        <FilterSelect
          label="Vârsta victimei"
          value={filters.age ?? ALL}
          options={[[ALL, "Toate vârstele"], ...AGE_GROUPS.map((g): Option => [g.key, g.label])]}
          onChange={(v) => onChange({ age: (v || null) as ArchiveFilters["age"] })}
        />
        <FilterSelect
          label="Relația cu victima"
          value={filters.relationship ?? ALL}
          options={[[ALL, "Toate relațiile"], ...RELATIONSHIPS.map((r): Option => [r.key, r.label])]}
          onChange={(v) => onChange({ relationship: (v || null) as ArchiveFilters["relationship"] })}
        />
        <FilterSelect
          label="Urban sau rural"
          value={filters.area ?? ALL}
          options={[[ALL, "Urban și rural"], ...AREAS.map((a): Option => [a.key, a.label])]}
          onChange={(v) => onChange({ area: (v || null) as ArchiveFilters["area"] })}
        />
        <DateInput label="De la" value={filters.from} min={minDate} max={filters.to ?? maxDate} onChange={(from) => onChange({ from })} />
        <DateInput label="Până la" value={filters.to} min={filters.from ?? minDate} max={maxDate} onChange={(to) => onChange({ to })} />
      </div>
      <p className="mt-4 px-1 text-[0.9375rem] leading-6 text-ink-2">
        Intervalul folosește data incidentului, nu data articolului. „Nu se știe” înseamnă că articolele nu spun asta.
      </p>
    </div>
  );
}

type Option = [value: string, text: string];

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
}): ReactNode {
  return (
    <PillSelect
      aria-label={label}
      text={options.find(([v]) => v === value)?.[1] ?? options[0]![1]}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="max-sm:pr-5 max-sm:pl-5 max-[23.4375rem]:gap-2 max-[23.4375rem]:pr-4 max-[23.4375rem]:pl-4"
    >
      {options.map(([v, text]) => (
        <option key={v} value={v}>
          {text}
        </option>
      ))}
    </PillSelect>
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
    <div className="flex h-[3.125rem] items-center gap-3 rounded-full border border-line-strong bg-surface pr-5 pl-6 text-wine transition-colors duration-150 hover:border-accent/60 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-3 has-[:focus-visible]:outline-accent max-sm:pl-5">
      <label htmlFor={id} className="shrink-0 text-[1rem]">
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
        className={`min-w-0 flex-1 bg-transparent text-[1rem] outline-none [&::-webkit-calendar-picker-indicator]:opacity-60 ${value ? "" : "text-muted"}`}
      />
    </div>
  );
}
