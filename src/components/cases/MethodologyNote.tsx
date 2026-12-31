import { Container } from "@/components/ui/Container";
import { PillLink } from "@/components/ui/Pill";

/** One line on how cases are counted, with the way to the full explanation. */
export function MethodologyNote({ wide = false }: { wide?: boolean }) {
  return (
    <section aria-labelledby="numarare-titlu">
      <Container wide={wide}>
        <div className="flex flex-col items-start justify-between gap-6 border-t border-line pt-10 sm:pt-12 md:flex-row md:items-center">
          <div>
            <h2 id="numarare-titlu" className="title-small">
              Cum numărăm cazurile?
            </h2>
            <p className="mt-3 text-[1.0625rem] leading-7 md:text-[1.125rem]">
              Un incident apare o singură dată, chiar dacă mai multe publicații au scris despre el.
            </p>
          </div>
          <PillLink href="/metodologie">Vezi metodologia</PillLink>
        </div>
      </Container>
    </section>
  );
}
