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
  return cases.map((c) => ({ ...c.primarySource, title: c.title })).filter((a) => a.url.startsWith(PATH_PREFIX));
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
      <Container className="pt-7 pb-16 md:pt-14 md:pb-24">
        <article className="max-w-[46rem]">
          <p className="eyebrow">Articol fictiv — pagină demonstrativă</p>
          <h1 className="mt-4 font-display text-[2rem] leading-[1.2] text-ink md:text-[2.75rem]">{article.title}</h1>
          <p className="mt-5 text-[1rem] text-ink-2">
            {article.publicationName} · <time dateTime={article.publishedOn}>{formatRomanianDate(article.publishedOn)}</time>
          </p>
          <p className="mt-8 border-t border-line pt-8 text-[1.0625rem] leading-7 text-ink-2 md:text-[1.125rem]">
            Această pagină ține locul articolului original în versiunea demonstrativă. Titlul, publicația și data sunt fictive. Pe site-ul
            public, linkurile deschid direct articolul original, pe site-ul publicației.
          </p>
        </article>
      </Container>
    </main>
  );
}
