import type { Metadata } from "next";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { Container } from "@/components/ui/Container";
import { PillLink } from "@/components/ui/Pill";

export const metadata: Metadata = { title: "Pagina nu a fost găsită" };

/** Rendered outside the "(site)" layout, so it brings the public chrome itself. */
export default function NotFound() {
  return (
    <SiteChrome>
      <main>
        <Container className="pt-7 pb-16 md:pt-14 md:pb-24">
          <p className="eyebrow">Eroare 404</p>
          <h1 className="title-page mt-2.5">Pagina nu a fost găsită</h1>
          <p className="mt-4 text-[1.0625rem] leading-7 text-ink-2 md:mt-6 md:text-[1.125rem]">Adresa nu există sau pagina a fost mutată.</p>
          <p className="mt-9">
            <PillLink href="/">Vezi harta</PillLink>
          </p>
        </Container>
      </main>
    </SiteChrome>
  );
}
