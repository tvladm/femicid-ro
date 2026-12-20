import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Container } from "@/components/ui/Container";
import { isDemoMode } from "@/lib/config/site";
import { getPublishedData } from "@/lib/data/published";
import { formatRomanianDate } from "@/lib/formatting/dates";

/**
 * Stand-in "original source" for fictional demonstration articles, so source
 * links can be tested without pointing at real news websites. Exists only in
 * demonstration mode and is never indexed.
 */

export const metadata: Metadata = {
  title: "Articol demonstrativ",
  robots: { index: false, follow: false },
};

const PATH_PREFIX = "/demonstrativ/articol/";

/** Fictional articles are addressed by URL, which is stable in the JSON file and the database. */
async function demoArticles() {
  if (!isDemoMode()) return [];
  const { cases } = await getPublishedData();
  return cases.flatMap((c) => [c.primarySource, ...c.otherSources]).filter((a) => a.url.startsWith(PATH_PREFIX));
}

export async function generateStaticParams() {
  const articles = await demoArticles();
  if (articles.length === 0) return [{ id: "_" }];
  return articles.map((a) => ({ id: a.url.slice(PATH_PREFIX.length) }));
}

export default async function DemoArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const article = (await demoArticles()).find((a) => a.url === `${PATH_PREFIX}${id}`);
  if (!article) notFound();

  return (
    <main>
      <Container className="pt-14 pb-16 sm:pt-20">
        <article className="max-w-[42rem]">
          <p className="inline-block rounded-xs bg-burgundy-soft px-2.5 py-1 text-[0.8125rem] font-medium text-burgundy-dark">
            Articol fictiv — pagină demonstrativă
          </p>
          <p className="mt-6 text-[0.875rem] text-muted">
            {article.publicationName} · <time dateTime={article.publishedOn}>{formatRomanianDate(article.publishedOn)}</time>
          </p>
          <h1 className="mt-2 font-serif text-[2rem] leading-[1.15] font-normal tracking-[-0.015em] text-ink sm:text-[2.5rem]">
            {article.title}
          </h1>
          <p className="mt-6 text-[1.0625rem] leading-relaxed text-ink-2">
            Această pagină ține locul articolului original în versiunea demonstrativă a platformei. Titlul, publicația și data sunt
            fictive. În versiunea publică, linkurile vor deschide direct articolul de presă original, pe site-ul publicației.
          </p>
        </article>
      </Container>
    </main>
  );
}
