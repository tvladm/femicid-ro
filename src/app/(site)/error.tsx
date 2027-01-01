"use client";

import { Container } from "@/components/ui/Container";
import { QUIET_PILL } from "@/components/ui/Pill";

/** In place of a page that could not be made; the menu and the footer stay. */
export default function PageError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main>
      <Container className="pt-7 pb-16 md:pt-14 md:pb-24">
        <p className="eyebrow">Eroare</p>
        <h1 className="title-page mt-2.5">
          Pagina nu <span className="whitespace-nowrap">s-a</span> încărcat
        </h1>
        <p className="mt-4 text-[1.0625rem] leading-7 text-ink-2 md:mt-6 md:text-[1.125rem]">
          Este o problemă la noi. Încearcă din nou peste câteva momente.
        </p>
        <p className="mt-9">
          <button type="button" onClick={retry} className={QUIET_PILL}>
            Încearcă din nou
          </button>
        </p>
      </Container>
    </main>
  );
}
