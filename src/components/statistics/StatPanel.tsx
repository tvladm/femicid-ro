"use client";

import { useId, useState, type ReactNode } from "react";

interface StatPanelProps {
  /** The question the chart answers. */
  title: string;
  /** The answer in one sentence, with its denominator. */
  finding: string;
  /** Small print under the chart: coverage, exceptions, comparison. */
  notes?: string[];
  /** The same figures as a table. */
  table?: ReactNode;
  onDownload: () => void;
  children?: ReactNode;
}

/** One tab of the statistics page: question, answer, chart, small print. */
export function StatPanel({ title, finding, notes = [], table, onDownload, children }: StatPanelProps) {
  const [open, setOpen] = useState(false);
  const tableId = useId();
  return (
    <section>
      <h2 className="title-section">{title}</h2>
      <p className="mt-3 text-[1.0625rem] leading-7 text-pretty text-ink-2 md:mt-4 md:text-[1.125rem]">{finding}</p>
      {children && <div className="mt-8 md:mt-[2.125rem]">{children}</div>}
      <div className="mt-8 flex flex-col justify-between gap-x-12 gap-y-4 text-[0.9375rem] leading-6 lg:flex-row">
        <p className="max-w-[44rem] text-pretty text-muted">{notes.join(" ")}</p>
        <p className="flex shrink-0 flex-wrap gap-x-7 gap-y-2 text-wine">
          {table && (
            <button type="button" aria-expanded={open} aria-controls={tableId} onClick={() => setOpen(!open)} className="link-underline">
              {open ? "Ascunde tabelul" : "Vezi ca tabel"}
            </button>
          )}
          <button type="button" onClick={onDownload} className="link-underline">
            Descarcă datele (CSV)
          </button>
        </p>
      </div>
      {table && (
        <div id={tableId} hidden={!open} className="mt-8">
          {table}
        </div>
      )}
    </section>
  );
}

/** Plain table with thin rules; the first column names the row. */
export function DataTable({
  caption,
  hideCaption = false,
  headers,
  rows,
  footer = [],
  wide = false,
}: {
  caption: string;
  hideCaption?: boolean;
  headers: string[];
  rows: (string | number)[][];
  footer?: (string | number)[][];
  /** Part of the page rather than the text version of a chart: full width, body size, even columns. */
  wide?: boolean;
}) {
  const row = (cells: (string | number)[], strong: boolean) => (
    <tr key={String(cells[0])} className="border-t border-line">
      {cells.map((cell, i) =>
        i === 0 ? (
          <th key={i} scope="row" className={`text-left ${wide ? "py-4 pr-3" : "py-3 pr-4"} ${strong ? "font-semibold" : "font-normal"}`}>
            {cell}
          </th>
        ) : (
          <td key={i} className={`tabular py-3 text-right whitespace-nowrap ${wide ? "pl-2" : "pl-4"} ${strong ? "font-semibold" : ""}`}>
            {cell}
          </td>
        ),
      )}
    </tr>
  );
  return (
    <div className={`overflow-x-auto ${wide ? "" : "max-w-[42rem]"}`}>
      <table className={`w-full border-collapse border-b border-line text-[1rem] leading-6 ${wide ? "md:text-[1.125rem]" : ""}`}>
        <caption className={hideCaption ? "sr-only" : "pb-3 text-left font-semibold"}>{caption}</caption>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`pb-2 align-bottom text-[0.9375rem] font-normal text-muted ${i === 0 ? "pr-4 text-left" : wide ? "w-14 pl-2 text-right md:w-32" : "pl-4 text-right"}`}
              >
                {wide && i === 0 ? <span className="sr-only">{h}</span> : h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{rows.map((r) => row(r, false))}</tbody>
        {footer.length > 0 && <tfoot>{footer.map((r) => row(r, true))}</tfoot>}
      </table>
    </div>
  );
}
