import Link from "next/link";
import { MARK_CLASS, type Mark } from "./marks";

/** Shortest scale, so that one or two cases never fill the whole width. */
const MIN_DOMAIN = 5;

/** Horizontal bars, one per row, with the value printed at their end. */
export function BarList({ label, marks }: { label: string; marks: Mark[] }) {
  const domain = Math.max(MIN_DOMAIN, ...marks.map((m) => m.count));
  // Phones: long labels ("Persoană necunoscută victimei") need the wider column to stay on two lines.
  const labels = marks.some((m) => m.label.length > 20) ? "grid-cols-[10rem_minmax(0,1fr)]" : "grid-cols-[8.75rem_minmax(0,1fr)]";
  const row = `grid min-h-10 ${labels} items-center gap-x-3 md:min-h-12 md:grid-cols-[17rem_minmax(0,1fr)]`;
  return (
    <ul aria-label={label}>
      {marks.map((m) => (
        <li key={m.key}>
          {m.href ? (
            <Link href={m.href} prefetch={false} aria-label={`${m.description}. Vezi cazurile`} className={`group/mark ${row}`}>
              <BarBody mark={m} domain={domain} />
            </Link>
          ) : (
            <div className={row}>
              <BarBody mark={m} domain={domain} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function BarBody({ mark: m, domain }: { mark: Mark; domain: number }) {
  return (
    <>
      <span
        className={`text-[1rem] leading-[1.35] transition-colors duration-150 md:text-[1.125rem] ${m.count > 0 ? "" : "text-muted"} ${
          m.href ? "group-hover/mark:text-accent" : ""
        }`}
      >
        {m.label}
      </span>{" "}
      <span className="flex min-w-0 items-center gap-3">
        {m.drawn && m.count > 0 && (
          <span
            aria-hidden
            className={`block h-5 shrink-0 rounded-l-[0.25rem] rounded-r-[0.8125rem] transition-[width,background-color] duration-300 md:h-[1.625rem] ${MARK_CLASS[m.tone]}`}
            style={{ width: `calc((100% - 3rem) * ${m.count / domain})` }}
          />
        )}
        <span className={`tabular text-[1rem] md:text-[1.125rem] ${m.count > 0 ? "font-bold" : "text-muted"}`}>{m.value}</span>
      </span>
    </>
  );
}
