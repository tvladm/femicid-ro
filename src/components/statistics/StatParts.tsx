import type { ReactNode } from "react";

/** Section of the statistics page: a heavy rule, a short heading, the finding in words, then the figure. */
export function StatSection({
  id,
  title,
  finding,
  className = "",
  children,
}: {
  id: string;
  title: string;
  /** What the figure shows, computed from the data, with its denominator. */
  finding?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={`border-t-2 border-ink pt-4 ${className}`}>
      <h2 id={id} className="font-display scroll-mt-[calc(var(--header-height)+1.5rem)] text-[1.625rem] leading-[1.15] text-ink sm:text-[1.875rem]">
        {title}
      </h2>
      {finding && <div className="mt-2 max-w-[38rem] space-y-1.5 text-[1rem] leading-relaxed text-pretty text-ink-2">{finding}</div>}
      <div className="mt-8">{children}</div>
    </section>
  );
}

/** Plain data table: the text version of a figure. */
export function DataTable({
  caption,
  headers,
  rows,
  footer = [],
}: {
  caption: string;
  headers: string[];
  rows: (string | number)[][];
  footer?: (string | number)[][];
}) {
  const row = (r: (string | number)[], strong: boolean) => (
    <tr key={String(r[0])} className="border-b border-line">
      {r.map((cell, i) =>
        i === 0 ? (
          <th key={i} scope="row" className={`py-1.5 pr-4 ${strong ? "font-medium text-ink" : "font-normal text-ink-2"}`}>
            {cell}
          </th>
        ) : (
          <td key={i} className={`tabular py-1.5 pl-4 text-right text-ink ${strong ? "font-medium" : ""}`}>
            {cell}
          </td>
        ),
      )}
    </tr>
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-[0.875rem]">
        <caption className="pb-2 text-left text-[0.9375rem] font-medium text-ink">{caption}</caption>
        <thead>
          <tr className="border-b border-ink">
            {headers.map((h, i) => (
              <th key={h} scope="col" className={`py-1.5 align-bottom text-[0.8125rem] font-medium text-ink-2 ${i > 0 ? "pl-4 text-right" : "pr-4"}`}>
                {h}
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
