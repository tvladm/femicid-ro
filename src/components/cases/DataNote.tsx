import Link from "next/link";
import { Container } from "@/components/ui/Container";

/** Short transparency note on what the numbers mean and their limits. */
export function DataNote({ demo }: { demo: boolean }) {
  return (
    <section aria-labelledby="despre-date-titlu" className="mt-16 sm:mt-20">
      <Container>
        <div className="border-t-2 border-ink pt-4">
          <h2 id="despre-date-titlu" className="font-display text-[1.75rem] leading-tight text-ink sm:text-[2rem]">
            Despre aceste date
          </h2>
          <div className="mt-5 grid gap-x-16 gap-y-4 text-[1rem] leading-relaxed text-ink-2 md:grid-cols-2">
            <p>
              Fiecare caz pornește de la surse publice, de regulă articole de presă. Articolele sunt analizate automat, cu inteligență
              artificială, iar echipa verifică periodic cazurile publicate și le corectează sau le retrage pe cele greșite. Un incident
              relatat de mai multe publicații este numărat o singură dată.
            </p>
            <p>
              Cifrele arată doar cazurile documentate din surse publice, nu totalul cazurilor reale, și nu înlocuiesc statisticile oficiale.
              Un județ fără cazuri documentate nu înseamnă că acolo nu au avut loc astfel de incidente.
            </p>
          </div>
          {demo && (
            <p className="mt-4 text-burgundy-dark">
              În această versiune demonstrativă, toate cazurile, titlurile și publicațiile sunt fictive și servesc doar la testarea
              interfeței.
            </p>
          )}
          <p className="mt-5">
            <Link href="/despre" className="link-underline text-[1rem] font-medium text-ink">
              Despre proiect și metodologie
            </Link>
          </p>
        </div>
      </Container>
    </section>
  );
}
