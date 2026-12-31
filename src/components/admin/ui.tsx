import { Minus, Plus } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

/**
 * Small, shared building blocks for the administration area. Functional and
 * denser than the public site, in the same visual language.
 */

/** Rounded enough to be a pill on one line and a soft box for longer text. */
export const CONTROL =
  "w-full rounded-[1.375rem] border border-line-strong bg-surface px-4 text-[1rem] text-ink transition-colors duration-150 hover:border-accent/60 disabled:bg-wash disabled:text-muted";

export function TextField({
  label,
  hint,
  error,
  id,
  className = "",
  ...props
}: { label: string; hint?: ReactNode; error?: string; id: string } & ComponentProps<"input">) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className="block text-[0.9375rem] font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        aria-describedby={hint || error ? `${id}-desc` : undefined}
        aria-invalid={error ? true : undefined}
        className={`${CONTROL} mt-1.5 h-11`}
        {...props}
      />
      {(hint || error) && (
        <p id={`${id}-desc`} className={`mt-1.5 text-[0.875rem] ${error ? "text-accent" : "text-muted"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

export function SelectField({
  label,
  hint,
  id,
  children,
  className = "",
  ...props
}: { label: string; hint?: ReactNode; id: string; children: ReactNode } & ComponentProps<"select">) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className="block text-[0.9375rem] font-medium text-ink">
        {label}
      </label>
      <select id={id} aria-describedby={hint ? `${id}-desc` : undefined} className={`${CONTROL} select-chevron mt-1.5 h-11`} {...props}>
        {children}
      </select>
      {hint && (
        <p id={`${id}-desc`} className="mt-1.5 text-[0.875rem] text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

const BUTTON_BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[1rem] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60";

export const BUTTON = {
  primary: `${BUTTON_BASE} bg-accent-dark text-white hover:bg-accent-deep`,
  secondary: `${BUTTON_BASE} border border-line-strong bg-surface text-wine hover:border-accent/60 hover:bg-wash`,
  danger: `${BUTTON_BASE} border border-accent/40 bg-surface text-accent hover:border-accent`,
  link: "text-[0.9375rem] font-medium text-accent underline-offset-4 hover:text-accent-dark hover:underline",
};

export function Button({ variant = "primary", className = "", ...props }: { variant?: keyof typeof BUTTON } & ComponentProps<"button">) {
  return <button className={`${BUTTON[variant]} ${className}`} {...props} />;
}

export function Alert({ tone = "info", children }: { tone?: "info" | "error" | "success"; children: ReactNode }) {
  const styles = {
    info: "border-transparent bg-wash text-ink-2",
    error: "border-accent/40 bg-tint text-accent-dark",
    success: "border-line-strong bg-surface text-ink",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-md border px-5 py-4 text-[1rem] leading-relaxed ${styles}`}>
      {children}
    </div>
  );
}

export function AuthCard({ title, lead, children, footer }: { title: string; lead?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-[29rem] px-6 pt-12 pb-20 sm:pt-20">
      <h1 className="font-display text-[2.5rem] leading-[1.15] tracking-[-0.03em] text-ink">{title}</h1>
      {lead && <div className="mt-4 text-[1.0625rem] leading-relaxed text-ink-2">{lead}</div>}
      <div className="mt-8">{children}</div>
      {footer && <div className="mt-8 border-t border-line pt-6 text-[1rem] text-ink-2">{footer}</div>}
    </main>
  );
}

export function PageHeading({ title, lead, actions }: { title: string; lead?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
      <div className="min-w-0">
        <h1 className="font-display text-[2.25rem] leading-[1.15] tracking-[-0.03em] text-ink sm:text-[2.75rem]">{title}</h1>
        {lead && <div className="mt-3 max-w-[46rem] text-[1.0625rem] text-ink-2">{lead}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={BUTTON.link}>
      {children}
    </Link>
  );
}

/** `narrow` keeps texts and forms at a comfortable width, on the same left edge as the menu. */
export function AdminPage({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return (
    <main className={`mx-auto pt-10 pb-20 ${ADMIN_WIDTH}`}>{narrow ? <div className="max-w-[52rem]">{children}</div> : children}</main>
  );
}

/** The administration area uses the full width of the header, with the public site's gutters. */
export const ADMIN_WIDTH = "w-[min(100%-3rem,84rem)] sm:w-[min(100%-5rem,84rem)]";

export function Section({ title, id, children, description }: { title: string; id?: string; children: ReactNode; description?: ReactNode }) {
  return (
    <section aria-labelledby={id ? `${id}-titlu` : undefined} id={id} className="mt-14">
      <h2 id={id ? `${id}-titlu` : undefined} className="title-small">
        {title}
      </h2>
      {description && <div className="mt-1.5 text-[1rem] text-ink-2">{description}</div>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** Small rounded label for a state. */
export function Badge({ tone = "quiet", children }: { tone?: "quiet" | "pink" | "strong" | "outline"; children: ReactNode }) {
  const styles = {
    quiet: "bg-grid text-ink-2",
    pink: "bg-tint text-accent-dark",
    strong: "bg-tint-strong text-wine",
    outline: "border border-accent/40 text-accent",
  }[tone];
  return <span className={`inline-block rounded-full px-3 py-0.5 text-[0.875rem] leading-6 whitespace-nowrap ${styles}`}>{children}</span>;
}

/** Plus / minus at the end of a <summary> inside `<details className="group">`. */
export function OpenMark() {
  return (
    <>
      <Plus aria-hidden strokeWidth={1.5} className="size-6 shrink-0 text-accent group-open:hidden" />
      <Minus aria-hidden strokeWidth={1.5} className="hidden size-6 shrink-0 text-accent group-open:block" />
    </>
  );
}

/** Links that filter a list, the current one on pink. */
export function FilterLinks({ label, items }: { label: string; items: { key: string; label: string; href: string; count?: number; current: boolean }[] }) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-1">
        {items.map((item) => (
          <li key={item.key}>
            <Link
              href={item.href}
              aria-current={item.current ? "page" : undefined}
              className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-[1rem] transition-colors duration-150 ${
                item.current ? "bg-tint font-semibold text-accent" : "text-ink-2 hover:bg-wash hover:text-ink"
              }`}
            >
              {item.label}
              {item.count !== undefined && <span className="text-[0.9375rem] font-normal">{item.count}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** "← Anterioare / Pagina 2 din 5 / Următoare →" under a long list. */
export function PageLinks({
  page,
  pages,
  hrefFor,
  labels = ["Anterioare", "Următoare"],
}: {
  page: number;
  pages: number;
  hrefFor: (page: number) => string;
  labels?: [previous: string, next: string];
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Paginare" className="mt-8 flex items-center gap-5 text-[1rem] text-ink-2">
      {page > 1 && (
        <Link href={hrefFor(page - 1)} className={BUTTON.secondary}>
          ← {labels[0]}
        </Link>
      )}
      <span>
        Pagina {page} din {pages}
      </span>
      {page < pages && (
        <Link href={hrefFor(page + 1)} className={BUTTON.secondary}>
          {labels[1]} →
        </Link>
      )}
    </nav>
  );
}
