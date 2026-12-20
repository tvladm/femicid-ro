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
      <Container className="pt-12 pb-24 sm:pt-16">
        <header className="max-w-[46rem]">
          <h1 className="font-serif text-[2.5rem] leading-[1.1] font-normal tracking-[-0.02em] text-ink sm:text-[3rem]">{title}</h1>
          <div className="mt-5 text-[1.125rem] leading-relaxed text-ink-2">{lead}</div>
          {meta && <p className="mt-4 text-[0.875rem] text-muted">{meta}</p>}
        </header>

        <div className="mt-12 grid gap-10 lg:grid-cols-[14rem_minmax(0,46rem)] lg:gap-16">
          <nav aria-label="Cuprins" className="lg:sticky lg:top-[calc(var(--header-height)+2rem)] lg:self-start">
            <h2 className="text-[0.8125rem] font-medium tracking-[0.06em] text-ink-2 uppercase">Cuprins</h2>
            <ol className="mt-3 space-y-1.5 border-l border-line text-[0.875rem]">
              {toc.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`} className="-ml-px block border-l border-transparent py-0.5 pl-3.5 text-ink-2 hover:border-burgundy hover:text-ink">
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
    <section id={id} aria-labelledby={`${id}-titlu`} className="scroll-mt-[calc(var(--header-height)+1.5rem)] border-t border-line pt-8 pb-6 first:border-t-0 first:pt-0">
      <h2 id={`${id}-titlu`} className="font-serif text-[1.75rem] leading-tight font-normal tracking-[-0.015em] text-ink">
        {title}
      </h2>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}
