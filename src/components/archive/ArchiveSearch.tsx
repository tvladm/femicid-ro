"use client";

import { useRef } from "react";
import { Search, X } from "lucide-react";
import { MAX_QUERY_LENGTH } from "@/lib/archive/filters";

interface ArchiveSearchProps {
  value: string;
  onChange: (value: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onSubmit: () => void;
}

/** Search field. Without JavaScript the form still submits as `?q=`. */
export function ArchiveSearch({ value, onChange, onFocus, onBlur, onSubmit }: ArchiveSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <form
      role="search"
      action="/cazuri"
      method="get"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <label htmlFor="cautare-cazuri" className="block text-[0.875rem] font-medium text-ink">
        Caută în arhivă
      </label>
      <div className="relative mt-2">
        <Search
          size={18}
          strokeWidth={1.75}
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted"
        />
        <input
          ref={inputRef}
          id="cautare-cazuri"
          name="q"
          type="search"
          value={value}
          maxLength={MAX_QUERY_LENGTH}
          onChange={(e) => onChange(e.target.value)}
          onFocus={onFocus}
          onBlur={onBlur}
          placeholder="Titlu, județ sau publicație"
          autoComplete="off"
          spellCheck={false}
          aria-describedby="cautare-ajutor"
          className="h-12 w-full rounded-sm border border-line-strong bg-surface pr-11 pl-11 text-[1rem] text-ink placeholder:text-muted hover:border-ink-2 focus:border-ink-2 [&::-webkit-search-cancel-button]:hidden"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange("");
              inputRef.current?.focus();
            }}
            className="absolute top-1/2 right-1.5 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-sm text-muted hover:bg-wash hover:text-ink"
            aria-label="Șterge căutarea"
          >
            <X size={17} strokeWidth={1.75} aria-hidden />
          </button>
        )}
      </div>
      <p id="cautare-ajutor" className="mt-1.5 text-[0.8125rem] text-muted">
        Caută și după localitate. Diacriticele sunt opționale: „Iasi” găsește și „Iași”.
      </p>
    </form>
  );
}
