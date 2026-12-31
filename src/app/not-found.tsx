import Link from "next/link";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { Container } from "@/components/ui/Container";

/** Rendered outside the "(site)" layout, so it brings the public chrome itself. */
export default function NotFound() {
  return (
    <SiteChrome>
    <main>
      <Container className="pt-20 pb-16">
        <div className="max-w-[40rem]">
          <p className="text-[0.9375rem] text-ink-2">Eroare 404</p>
          <h1 className="mt-3 font-display text-[2.75rem] leading-[1.02] text-ink">
            Pagina nu a fost găsită
          </h1>
          <p className="mt-5 text-[1.0625rem] leading-relaxed text-ink-2">
            Adresa accesată nu există sau a fost mutată.
          </p>
          <Link href="/" className="link-underline mt-8 inline-block text-[1rem] text-ink">
            Înapoi la hartă
          </Link>
        </div>
      </Container>
    </main>
    </SiteChrome>
  );
}
