import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

/**
 * Small, shared building blocks for the administration area. Functional and
 * dense, in the same restrained visual language as the public site.
 */

export const CONTROL =
  "w-full rounded-sm border border-line-strong bg-surface px-3 text-[0.9375rem] text-ink hover:border-ink-2 focus:border-ink-2 disabled:bg-wash disabled:text-muted";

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
      <label htmlFor={id} className="block text-[0.875rem] font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        aria-describedby={hint || error ? `${id}-desc` : undefined}
        aria-invalid={error ? true : undefined}
        className={`${CONTROL} mt-1.5 h-10`}
        {...props}
      />
      {(hint || error) && (
        <p id={`${id}-desc`} className={`mt-1.5 text-[0.8125rem] ${error ? "text-burgundy" : "text-muted"}`}>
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
      <label htmlFor={id} className="block text-[0.875rem] font-medium text-ink">
        {label}
      </label>
      <select id={id} aria-describedby={hint ? `${id}-desc` : undefined} className={`${CONTROL} mt-1.5 h-10`} {...props}>
        {children}
      </select>
      {hint && (
        <p id={`${id}-desc`} className="mt-1.5 text-[0.8125rem] text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

const BUTTON_BASE =
  "inline-flex h-10 items-center justify-center gap-2 rounded-sm px-4 text-[0.9375rem] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60";

export const BUTTON = {
  primary: `${BUTTON_BASE} bg-ink text-white hover:bg-ink-2`,
  secondary: `${BUTTON_BASE} border border-line-strong bg-surface text-ink hover:border-ink-2`,
  danger: `${BUTTON_BASE} border border-burgundy/40 bg-surface text-burgundy hover:border-burgundy`,
  link: "text-[0.9375rem] font-medium text-burgundy underline-offset-4 hover:text-burgundy-dark hover:underline",
};

export function Button({ variant = "primary", className = "", ...props }: { variant?: keyof typeof BUTTON } & ComponentProps<"button">) {
  return <button className={`${BUTTON[variant]} ${className}`} {...props} />;
}

export function Alert({ tone = "info", children }: { tone?: "info" | "error" | "success"; children: ReactNode }) {
  const styles = {
    info: "border-line bg-wash text-ink-2",
    error: "border-burgundy/30 bg-burgundy-soft text-burgundy-dark",
    success: "border-line-strong bg-surface text-ink",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-sm border px-4 py-3 text-[0.9375rem] leading-relaxed ${styles}`}>
      {children}
    </div>
  );
}

export function AuthCard({ title, lead, children, footer }: { title: string; lead?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-[26rem] px-5 pt-16 pb-20 sm:pt-24">
      <h1 className="font-serif text-[2rem] leading-[1.15] font-normal tracking-[-0.015em] text-ink">{title}</h1>
      {lead && <div className="mt-3 text-[0.9375rem] leading-relaxed text-ink-2">{lead}</div>}
      <div className="mt-8">{children}</div>
      {footer && <div className="mt-8 border-t border-line pt-5 text-[0.9375rem] text-ink-2">{footer}</div>}
    </main>
  );
}

export function PageHeading({ title, lead, actions }: { title: string; lead?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
      <div className="min-w-0">
        <h1 className="font-serif text-[1.875rem] leading-[1.15] font-normal tracking-[-0.015em] text-ink">{title}</h1>
        {lead && <div className="mt-2 text-[0.9375rem] text-ink-2">{lead}</div>}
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

export function AdminPage({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return <main className={`mx-auto w-full ${narrow ? "max-w-[56rem]" : "max-w-[90rem]"} px-5 pt-8 pb-20 sm:px-8`}>{children}</main>;
}

export function Section({ title, id, children, description }: { title: string; id?: string; children: ReactNode; description?: ReactNode }) {
  return (
    <section aria-labelledby={id ? `${id}-titlu` : undefined} id={id} className="mt-10">
      <h2 id={id ? `${id}-titlu` : undefined} className="text-[0.8125rem] font-medium tracking-[0.06em] text-ink-2 uppercase">
        {title}
      </h2>
      {description && <div className="mt-1 text-[0.875rem] text-muted">{description}</div>}
      <div className="mt-3">{children}</div>
    </section>
  );
}
