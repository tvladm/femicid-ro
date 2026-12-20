import type { Metadata } from "next";
import { Container } from "@/components/ui/Container";
import { QuickExit } from "./QuickExit";

export const metadata: Metadata = {
  title: "Ai nevoie de ajutor?",
  description: "Numere de urgență și linii de sprijin pentru persoanele care se confruntă cu violență domestică în România.",
};

/**
 * Contact details on this page MUST be re-verified against official sources
 * (112.ro, anes.gov.ro, anpdca.ro) before public release. See TASKS.md.
 * Phase 1 shows only the three numbers corroborated by multiple sources.
 */
const CONTACTS_OFFICIALLY_VERIFIED = false;

interface Helpline {
  number: string;
  /** Digits for the tel: link. */
  tel: string;
  title: string;
  description: string;
  details: string;
}

const HELPLINES: Helpline[] = [
  {
    number: "112",
    tel: "112",
    title: "Numărul unic pentru apeluri de urgență",
    description: "Sună imediat dacă tu sau altcineva sunteți în pericol.",
    details: "Gratuit, non-stop. Poliție, ambulanță, pompieri.",
  },
  {
    number: "0800 500 333",
    tel: "0800500333",
    title: "Linia telefonică gratuită pentru victimele violenței domestice",
    description:
      "Informare, consiliere și îndrumare către servicii de sprijin pentru victimele violenței domestice. Apelul poate fi anonim.",
    details: "Gratuit, non-stop. Operată de Agenția Națională pentru Egalitatea de Șanse între Femei și Bărbați (ANES).",
  },
  {
    number: "119",
    tel: "119",
    title: "Numărul pentru semnalarea abuzurilor asupra copiilor",
    description: "Pentru situațiile de abuz, neglijare sau exploatare a unui copil.",
    details: "Gratuit, non-stop.",
  },
];

export default function HelpPage() {
  return (
    <main>
      <Container className="pt-14 pb-24 sm:pt-20">
        <div className="max-w-[46rem]">
          <h1 className="font-serif text-[2.5rem] leading-[1.1] font-normal tracking-[-0.02em] text-ink sm:text-[3rem]">
            Ai nevoie de ajutor?
          </h1>
          <p className="mt-5 text-[1.125rem] leading-relaxed text-ink-2">
            Dacă tu sau o persoană apropiată vă aflați în pericol imediat, sună la <strong className="font-semibold text-ink">112</strong>.
            Nu trebuie să ai dovezi și nu trebuie să ai certitudinea că situația este „suficient de gravă” pentru a cere ajutor.
          </p>

          <ul className="mt-10 border-t border-line">
            {HELPLINES.map((h) => (
              <li key={h.tel} className="grid gap-2 border-b border-line py-6 sm:grid-cols-[13.5rem_minmax(0,1fr)] sm:gap-8">
                <a
                  href={`tel:${h.tel}`}
                  className="tabular font-serif text-[2rem] leading-none font-normal whitespace-nowrap text-burgundy hover:text-burgundy-dark"
                  aria-label={`Sună la ${h.number.split("").join(" ")}`}
                >
                  {h.number}
                </a>
                <div>
                  <h2 className="text-[1.0625rem] leading-snug font-medium text-ink">{h.title}</h2>
                  <p className="mt-1.5 text-[1rem] leading-relaxed text-ink-2">{h.description}</p>
                  <p className="mt-1.5 text-[0.875rem] text-muted">{h.details}</p>
                </div>
              </li>
            ))}
          </ul>

          <section aria-labelledby="ordin-titlu" className="mt-12">
            <h2 id="ordin-titlu" className="font-serif text-[1.625rem] font-normal text-ink">
              Ordinul de protecție
            </h2>
            <p className="mt-3 text-[1rem] leading-relaxed text-ink-2">
              Poliția poate emite, în situațiile de risc, un ordin de protecție provizoriu, iar instanța poate emite un ordin de
              protecție la cererea victimei. Poți solicita informații despre aceste măsuri la 112, la orice secție de poliție sau la
              linia gratuită 0800 500 333.
            </p>
          </section>

          <section aria-labelledby="iesire-titlu" className="mt-12 rounded-sm border border-line bg-surface p-5 sm:p-6">
            <h2 id="iesire-titlu" className="text-[1.0625rem] font-medium text-ink">
              Despre butonul „Ieșire rapidă”
            </h2>
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-2">
              Butonul te duce imediat pe un site neutru și înlocuiește această pagină în fila curentă. Nu șterge însă istoricul
              browserului și nu garantează confidențialitatea. Dacă îți faci griji că cineva îți verifică dispozitivul, folosește o
              fereastră privată sau un dispozitiv în care ai încredere și șterge istoricul după vizită.
            </p>
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-2">
              Această pagină nu folosește reclame, instrumente de analiză a comportamentului sau formulare și nu colectează date
              personale.
            </p>
          </section>

          {!CONTACTS_OFFICIALLY_VERIFIED && (
            <p className="mt-10 text-[0.8125rem] leading-relaxed text-muted">
              Notă pentru versiunea de dezvoltare: numerele de mai sus vor fi reverificate cu sursele oficiale înainte de lansarea
              publică a platformei.
            </p>
          )}
        </div>
      </Container>
      <QuickExit />
    </main>
  );
}
