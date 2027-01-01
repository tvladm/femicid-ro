import { Phone } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { pageMetadata } from "@/lib/config/page-metadata";
import { COUNTRIES, type CountryKey } from "@/lib/geography/countries";
import { QuickExit } from "./QuickExit";

export const metadata = pageMetadata({
  title: "Ai nevoie de ajutor?",
  description: "Numere de urgență și linii de sprijin pentru persoanele care se confruntă cu violență domestică, în România și în Republica Moldova.",
  canonical: "/ajutor",
});

/**
 * Checked on 1 January 2027 against what the official sites of both countries
 * say (the addresses are in TASKS.md). Check again whenever something here changes.
 */
interface Helpline {
  number: string;
  /** Digits for the tel: link. */
  tel: string;
  title: string;
  description: string;
  details: string;
}

/** The same in both countries. */
const EMERGENCY: Helpline = {
  number: "112",
  tel: "112",
  title: "Dacă tu sau altcineva sunteți în pericol, sună acum.",
  description: "Numărul unic pentru apeluri de urgență: poliție, ambulanță, pompieri.",
  details: "Gratuit, non-stop, în România și în Republica Moldova.",
};

const HELPLINES: Readonly<Record<CountryKey, Helpline[]>> = {
  ro: [
    {
      number: "0800 500 333",
      tel: "0800500333",
      title: "Linia pentru victimele violenței domestice",
      description: "Informare, consiliere și îndrumare către servicii de sprijin. Apelul poate fi anonim.",
      details: "Gratuit, non-stop. Operată de Agenția Națională pentru Egalitatea de Șanse între Femei și Bărbați (ANES).",
    },
    {
      number: "119",
      tel: "119",
      title: "Numărul pentru abuzuri asupra copiilor",
      description: "Pentru situațiile de abuz, neglijare sau exploatare a unui copil.",
      details: "Gratuit, non-stop.",
    },
  ],
  md: [
    {
      number: "0 8008 8008",
      tel: "080088008",
      title: "Telefonul de Încredere pentru Femei și Fete",
      description: "Consiliere psihologică și juridică în cazuri de violență în familie sau violență sexuală. Apelul este anonim.",
      details: "Gratuit, non-stop. Operat de Centrul Internațional „La Strada”.",
    },
    {
      number: "116 111",
      tel: "116111",
      title: "Telefonul Copilului",
      description: "Pentru copii și pentru adulții îngrijorați de siguranța unui copil. Apelul este anonim.",
      details: "Gratuit, non-stop. Serviciu al Ministerului Muncii și Protecției Sociale.",
    },
  ],
};

export default function HelpPage() {
  return (
    <main>
      <Container className="pt-7 pb-6 md:pt-14 md:pb-8">
        <p className="eyebrow">Ajutor</p>
        <h1 className="title-page mt-2.5">Ai nevoie de ajutor?</h1>
        <p className="mt-4 max-w-[36rem] text-[1.0625rem] leading-7 text-ink-2 md:mt-6 md:text-[1.125rem]">
          Nu trebuie să ai dovezi și nu trebuie să ai certitudinea că situația este „suficient de gravă” pentru a cere ajutor.
        </p>

        <section
          aria-label="Urgențe"
          className="mt-9 grid items-center gap-x-14 gap-y-5 rounded-box bg-wash px-6 py-8 md:mt-11 md:grid-cols-[auto_minmax(0,1fr)] md:px-12 md:py-11"
        >
          <a
            href={`tel:${EMERGENCY.tel}`}
            aria-label={`Sună la ${EMERGENCY.number}`}
            className="flex items-center justify-between font-display text-[5.5rem] leading-[0.9] tracking-[-0.04em] text-accent transition-colors duration-150 hover:text-accent-dark md:text-[8.5rem]"
          >
            {EMERGENCY.number}
            <CallMark className="bg-accent-dark text-white" />
          </a>
          <div>
            <h2 className="title-small md:text-[1.75rem]">{EMERGENCY.title}</h2>
            <p className="mt-3 text-[1.0625rem] leading-7 text-ink-2 md:text-[1.125rem]">{EMERGENCY.description}</p>
            <p className="mt-1 text-[1rem] leading-6 text-ink-2">{EMERGENCY.details}</p>
          </div>
        </section>

        {Object.values(COUNTRIES).map(({ key, name }) => (
          <section key={key} aria-labelledby={`linii-${key}`} className="mt-11 md:mt-14">
            <h2 id={`linii-${key}`} className="eyebrow border-b border-line pb-4">
              {name}
            </h2>
            <ul>
              {HELPLINES[key].map((h) => (
                <li key={h.tel} className="grid gap-x-14 gap-y-4 border-b border-line py-8 md:grid-cols-[20rem_minmax(0,1fr)]">
                  <a
                    href={`tel:${h.tel}`}
                    aria-label={`Sună la ${h.number}`}
                    className="flex items-center justify-between gap-4 self-start font-display text-[clamp(1.875rem,10.4vw,2.375rem)] leading-none whitespace-nowrap text-ink transition-colors duration-150 hover:text-accent md:text-[2.75rem]"
                  >
                    {h.number}
                    <CallMark className="bg-tint text-accent" />
                  </a>
                  <div>
                    <h3 className="text-[1.125rem] leading-7 font-semibold text-ink md:text-[1.25rem]">{h.title}</h3>
                    <p className="mt-1.5 text-[1.0625rem] leading-7 text-ink-2 md:text-[1.125rem]">{h.description}</p>
                    <p className="mt-1.5 text-[1rem] leading-6 text-ink-2">{h.details}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <div className="mt-12 grid gap-x-16 gap-y-10 md:mt-16 md:grid-cols-2">
          <section aria-labelledby="ordin-titlu">
            <h2 id="ordin-titlu" className="title-small">
              Ordinul de protecție
            </h2>
            <p className="mt-3 text-[1.0625rem] leading-7 text-ink-2">
              În România, poliția poate emite, în situațiile de risc, un ordin de protecție provizoriu, iar instanța poate emite un ordin de
              protecție la cererea victimei. Pentru informații, mergi la orice secție de poliție sau sună la linia gratuită 0800 500 333.
            </p>
            <p className="mt-3 text-[1.0625rem] leading-7 text-ink-2">
              În Republica Moldova, poliția poate emite un ordin de restricție de urgență, iar instanța, o ordonanță de protecție. Pentru
              informații, sună la 0 8008 8008.
            </p>
            <p className="mt-3 text-[1.0625rem] leading-7 text-ink-2">Dacă ești în pericol, sună la 112.</p>
          </section>

          <section aria-labelledby="iesire-titlu">
            <h2 id="iesire-titlu" className="title-small">
              Butonul „Ieșire rapidă”
            </h2>
            <p className="mt-3 text-[1.0625rem] leading-7 text-ink-2">
              Te duce imediat pe un site neutru, dar nu șterge istoricul browserului. Dacă cineva îți verifică telefonul sau calculatorul,
              folosește alt dispozitiv sau o fereastră privată. Dacă ștergi istoricul, șterge doar paginile acestui site: unul complet gol
              poate atrage atenția.
            </p>
            <p className="mt-3 text-[1.0625rem] leading-7 text-ink-2">Această pagină nu îți cere date personale și nu are reclame.</p>
          </section>
        </div>
      </Container>
      <QuickExit />
    </main>
  );
}

/** Phones only: shows that touching the number starts the call. */
function CallMark({ className }: { className: string }) {
  return (
    <span aria-hidden className={`grid size-12 shrink-0 place-items-center rounded-full md:hidden ${className}`}>
      <Phone strokeWidth={1.75} className="size-5" />
    </span>
  );
}
