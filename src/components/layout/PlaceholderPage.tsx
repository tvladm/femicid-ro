import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Container } from "@/components/ui/Container";

interface PlaceholderPageProps {
  title: string;
  lead: string;
  /** What the finished section will contain. */
  plannedItems: string[];
  children?: ReactNode;
}

/**
 * Intentional temporary page for sections planned in later phases.
 * States plainly that the section is in preparation; no fake content.
 */
export function PlaceholderPage({ title, lead, plannedItems, children }: PlaceholderPageProps) {
  return (
    <main>
      <Container className="pt-14 pb-8 sm:pt-20">
        <div className="max-w-[44rem]">
          <p className="text-[0.8125rem] font-medium tracking-[0.06em] text-burgundy uppercase">În pregătire</p>
          <h1 className="mt-3 font-serif text-[2.5rem] leading-[1.1] font-normal tracking-[-0.02em] text-ink sm:text-[3rem]">
            {title}
          </h1>
          <p className="mt-5 text-[1.125rem] leading-relaxed text-ink-2">{lead}</p>
          {children}
          <div className="mt-10 border-t border-line pt-6">
            <h2 className="text-[0.9375rem] font-medium text-ink">Ce va conține această secțiune</h2>
            <ul className="mt-3 space-y-2 text-[1rem] leading-relaxed text-ink-2">
              {plannedItems.map((item) => (
                <li key={item} className="flex gap-3">
                  <span aria-hidden className="mt-[0.7em] h-px w-3 shrink-0 bg-line-strong" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <Link
            href="/"
            className="group mt-10 inline-flex items-center gap-1.5 text-[0.9375rem] font-medium text-burgundy hover:text-burgundy-dark"
          >
            Înapoi la hartă
            <ArrowRight size={16} strokeWidth={1.75} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </Container>
    </main>
  );
}
