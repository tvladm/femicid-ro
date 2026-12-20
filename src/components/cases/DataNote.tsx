import Link from "next/link";
import { Container } from "@/components/ui/Container";

/** Short transparency note on what the numbers mean and their limits. */
export function DataNote({ demo }: { demo: boolean }) {
  return (
    <section aria-labelledby="despre-date-titlu" className="mt-20 sm:mt-24">
      <Container className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)] lg:gap-16">
        <h2 id="despre-date-titlu" className="font-serif text-[1.875rem] leading-tight font-normal tracking-[-0.015em] text-ink sm:text-[2.125rem]">
          Despre aceste date
        </h2>
        <div className="max-w-[44rem] space-y-4 border-t border-line pt-5 text-[1rem] leading-relaxed text-ink-2">
          <p>
            Fiecare caz este documentat pe baza unor surse publice, de regulă articole de presă, și este verificat de o persoană
            înainte de publicare. Un incident relatat de mai multe publicații este numărat o singură dată.
          </p>
          <p>
            Cifrele reprezintă doar cazurile documentate din surse publice, nu totalul cazurilor reale, și nu înlocuiesc statisticile
            oficiale. Un județ fără cazuri documentate nu înseamnă că acolo nu au avut loc astfel de incidente.
          </p>
          {demo && (
            <p className="text-burgundy-dark">
              În această versiune demonstrativă, toate cazurile, titlurile și publicațiile sunt fictive și servesc doar la testarea
              interfeței.
            </p>
          )}
          <p>
            <Link href="/despre" className="link-underline text-ink">
              Despre proiect și metodologie
            </Link>
          </p>
        </div>
      </Container>
    </section>
  );
}
