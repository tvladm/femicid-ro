import { Minus, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Container } from "@/components/ui/Container";
import { TableOfContents, type TocItem } from "./TableOfContents";

export type { TocItem };

interface ArticlePageProps {
  eyebrow: string;
  title: string;
  lead: ReactNode;
  toc: TocItem[];
  children: ReactNode;
}

/**
 * Page of running text: title and lead, then the list of sections beside the
 * text. The first sections are open, the others are rows with a "+".
 */
export function ArticlePage({ eyebrow, title, lead, toc, children }: ArticlePageProps) {
  return (
    <main>
      <Container className="pt-7 pb-6 md:pt-14 md:pb-8">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="title-page mt-2.5">{title}</h1>
        <div className="mt-4 max-w-[39rem] text-[1.0625rem] leading-7 text-ink-2 md:mt-6 md:text-[1.125rem]">{lead}</div>

        <div className="mt-9 grid border-t border-line md:mt-[2.625rem] lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-x-12 xl:grid-cols-[minmax(0,1fr)_44.25rem]">
          <div className="hidden lg:block">
            <TableOfContents items={toc} className="sticky top-0 pt-[2.5625rem]" />
          </div>
          <div className="prose-editorial min-w-0 pt-9 md:pt-[3.3125rem]">{children}</div>
        </div>
      </Container>
    </main>
  );
}

/** Section that is always open. */
export function ArticleSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-titlu`} className="mb-10 scroll-mt-10 md:mb-[2.0625rem]">
      <h2 id={`${id}-titlu`} className="title-section">
        {title}
      </h2>
      <div className="mt-3 space-y-4 md:mt-[1.1875rem]">{children}</div>
    </section>
  );
}

/** Row with a "+": the title is always visible, the text opens under it. */
export function ArticleDetails({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <details id={id} className="group scroll-mt-4 border-t border-line md:[section+&]:mt-[2.625rem]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-6 transition-colors duration-150 hover:text-accent md:py-[2.4375rem] [&::-webkit-details-marker]:hidden">
        <h2 className="title-small">{title}</h2>
        <Plus aria-hidden strokeWidth={1.5} className="-mr-1.5 size-8 shrink-0 text-accent group-open:hidden" />
        <Minus aria-hidden strokeWidth={1.5} className="-mr-1.5 hidden size-8 shrink-0 text-accent group-open:block" />
      </summary>
      <div className="space-y-4 pb-9 md:-mt-2 md:pb-12">{children}</div>
    </details>
  );
}

/** Pink box beside the running text. */
export function ArticleBox({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="mt-7 rounded-box bg-wash px-6 pt-5 pb-6 md:mt-[2.125rem] md:px-[2.0625rem] md:pt-6 md:pb-[2.125rem]">
      {label && <p className="eyebrow mb-1">{label}</p>}
      {children}
    </div>
  );
}
