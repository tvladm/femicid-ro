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
      className="relative min-w-0"
    >
      <Search
        aria-hidden
        strokeWidth={1.75}
        className="pointer-events-none absolute top-1/2 left-5 size-[1.1875rem] -translate-y-1/2 text-accent"
      />
      <input
        ref={inputRef}
        id="cautare-cazuri"
        name="q"
        type="search"
        aria-label="Caută în arhivă"
        value={value}
        maxLength={MAX_QUERY_LENGTH}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder="Caută un titlu, un loc, o publicație"
        autoComplete="off"
        spellCheck={false}
        className="h-[3.125rem] w-full rounded-full border border-line-strong bg-surface pr-12 pl-13 text-[1rem] text-ink transition-colors duration-150 placeholder:text-muted hover:border-accent/60 focus-visible:rounded-full [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          className="absolute top-1/2 right-1.5 grid size-10 -translate-y-1/2 place-items-center rounded-full text-ink-2 transition-colors duration-150 hover:bg-tint hover:text-wine"
          aria-label="Șterge căutarea"
        >
          <X aria-hidden strokeWidth={1.75} className="size-[1.125rem]" />
        </button>
      )}
    </form>
  );
}
