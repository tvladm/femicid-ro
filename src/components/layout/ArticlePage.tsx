import type { ReactNode } from "react";
import { Container } from "@/components/ui/Container";

export interface TocItem {
  id: string;
  label: string;
}

interface ArticlePageProps {
  title: string;
  lead: ReactNode;
  toc: TocItem[];
  /** Short line under the lead (e.g. last revision). */
  meta?: ReactNode;
  children: ReactNode;
}

/**
 * Long-form editorial page: readable measure, table of contents beside the
 * text on large screens and above it on small ones.
 */
export function ArticlePage({ title, lead, toc, meta, children }: ArticlePageProps) {
  return (
    <main>
      <Container className="pt-10 pb-16 sm:pt-14">
        <header className="max-w-[46rem]">
          <h1 className="font-display text-[2.75rem] leading-[1.02] text-ink sm:text-[3.5rem]">{title}</h1>
          <div className="mt-5 text-[1.125rem] leading-relaxed text-ink-2">{lead}</div>
          {meta && <p className="mt-4 text-[0.875rem] text-muted">{meta}</p>}
        </header>

        <div className="mt-12 grid gap-10 lg:grid-cols-[14rem_minmax(0,46rem)] lg:gap-16">
          <nav aria-label="Cuprins" className="lg:sticky lg:top-[calc(var(--header-height)+2rem)] lg:self-start">
            <h2 className="border-t-2 border-ink pt-3 text-[0.9375rem] font-medium text-ink">Cuprins</h2>
            <ol className="mt-2 space-y-1 text-[0.9375rem]">
              {toc.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`} className="block py-0.5 leading-snug text-ink-2 underline-offset-4 hover:text-ink hover:underline">
                    {item.label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <div className="prose-editorial min-w-0">{children}</div>
        </div>
      </Container>
    </main>
  );
}

/** A numbered page section with an anchor target below the sticky header. */
export function ArticleSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-titlu`} className="scroll-mt-[calc(var(--header-height)+1.5rem)] border-t-2 border-ink pt-4 pb-10">
      <h2 id={`${id}-titlu`} className="font-display text-[1.75rem] leading-tight text-ink">
        {title}
      </h2>
      <div className="mt-3 space-y-4">{children}</div>
    </section>
  );
}
