import type { ReactNode } from "react";
import { ArticleBox, ArticleDetails, ArticlePage, ArticleSection, type TocItem } from "@/components/layout/ArticlePage";
import { SiteLink } from "@/components/ui/SiteLink";
import { pageMetadata } from "@/lib/config/page-metadata";
import { getContactEmail, getOperatorName } from "@/lib/config/site";
import { getPublishedData } from "@/lib/data/published";
import { formatRomanianDate } from "@/lib/formatting/dates";
import { COUNTRIES } from "@/lib/geography/countries";

export const metadata = pageMetadata({
  title: "Metodologie",
  description:
    "Cum numără Femicid România cazurile: ce este un caz, ce dată folosim, ce numărăm ca femicid, cum găsim cazurile și ce limite au cifrele.",
  canonical: "/metodologie",
});

/** Primary reference for the definition (verified title, publishers, year). */
const UN_FRAMEWORK = {
  title:
    "Statistical framework for measuring the gender-related killings of women and girls (also referred to as “femicide/feminicide”)",
  url: "https://www.unodc.org/documents/data-and-analysis/statistics/Statistical_framework_femicide_2022.pdf",
};

/** Official text; checked on 1 January 2027 through a search of the site and the report of G4Media. */
const LAW_URL = "https://legislatie.just.ro/Public/DetaliiDocumentAfis/309755";

/** Killings of 2025, also from abroad; drawn from the press, the police and two other lists, Stop Femicidelor among them. */
const SCENA9_URL = "https://www.scena9.ro/article/2025-12-luni-59-de-femicide";

/** `automatizare` is also the address the collecting program gives to publishers. */
const TOC: TocItem[] = [
  { id: "caz", label: "Cazuri și victime" },
  { id: "femicid", label: "Ce este un femicid" },
  { id: "data", label: "Data incidentului" },
  { id: "automatizare", label: "Cum găsim cazurile" },
  { id: "nu-se-stie", label: "Informații lipsă" },
  { id: "limite", label: "Cum citim cifrele" },
  { id: "surse", label: "Surse și corecturi" },
  { id: "despre", label: "Despre proiect" },
];

/** In step with FEMICIDE_DEFINITION, which the AI goes by (src/lib/ingestion/anthropic.ts). */
const CRITERIA: [title: string, items: string[]][] = [
  ["Numărăm când autorul este", ["partenerul sau fostul partener", "un membru al familiei", "altcineva, iar motivul ține de gen"]],
  [
    "Nu numărăm",
    [
      "accidentele și sinuciderile",
      "tentativele la care victima a supraviețuit",
      "omorurile fără legătură cu genul",
      `cazurile din afara României${COUNTRIES.md.listed ? " (Republica Moldova are harta ei)" : ""}`,
    ],
  ],
];

/** From a newspaper to the site. True for the AI analysis; without it an editor decides about every article. */
const STEPS: [title: string, text: ReactNode][] = [
  [
    "Căutăm",
    <>
      Un program caută de mai multe ori pe zi articole noi în <a href="#surse">presa națională</a>.
    </>,
  ],
  [
    "Citim",
    "Articolele care par să descrie uciderea unei femei sunt citite de un model de inteligență artificială, de la firma Anthropic. El hotărăște dacă este un femicid, după definiția de mai sus, și are voie să noteze doar ce scrie în articol.",
  ],
  ["Grupăm", "Un femicid nou devine un caz pe site. Dacă incidentul este deja acolo, articolul este adăugat la cazul lui."],
  [
    "Verificăm",
    <>
      <strong>Cazurile nu sunt citite de o persoană înainte să apară pe site</strong> și pot conține greșeli. Echipa le verifică periodic și
      le corectează sau le scoate.
    </>,
  ],
];

/** Publications whose articles were collected by 31 December 2026; the full list is in Admin → Surse. */
const PUBLICATIONS =
  "Adevărul, Antena 3 CNN, Click!, Context.ro, Cotidianul, Digi24, Europa FM, G4Media, Gândul, HotNews.ro, Jurnalul, Libertatea, Mediafax, News.ro, Newsweek România, Observator, Realitatea, România TV, Spotmedia, Știri pe surse și Știrile ProTV";

/** Last change of the rules described here, not of the wording. */
const UPDATED_ON = "2027-01-01";

export default async function MethodologyPage() {
  const { meta } = await getPublishedData();
  const contactEmail = getContactEmail();
  const operator = getOperatorName();

  return (
    <ArticlePage
      eyebrow="Metodologie"
      title="Cum numărăm cazurile"
      lead={
        <p>
          Urmărim cazurile relatate în surse publice. Unele incidente nu apar în presă, așa că cifrele de pe site pot fi mai mici decât
          numărul real.
        </p>
      }
      toc={TOC}
    >
      <ArticleSection id="caz" title="Ce înseamnă un caz?">
        <p>
          Numărăm fiecare incident o singură dată, indiferent câte articole îl descriu. Separat, numărăm victimele fiecărui incident.
        </p>
        <ArticleBox label="Exemplu">
          <p>
            Dacă trei ziare scriu despre același incident în care au fost ucise două femei, în statistici apar{" "}
            <strong>un caz și două victime</strong>.
          </p>
        </ArticleBox>
      </ArticleSection>

      <ArticleSection id="femicid" title="Ce numărăm ca femicid?">
        <p>
          Femicidul este uciderea intenționată a unei femei sau a unei fete din motive legate de gen. Folosim{" "}
          <a href={UN_FRAMEWORK.url} target="_blank" rel="noopener noreferrer" title={UN_FRAMEWORK.title}>
            definiția UNODC și UN Women
            <span className="sr-only"> (se deschide într-o filă nouă)</span>
          </a>
          , aprobată de Comisia de Statistică a ONU în 2022. Numărăm și moartea provocată de o agresiune.
        </p>
        <div className="grid gap-x-12 gap-y-8 pt-3 pb-2 sm:grid-cols-2">
          {CRITERIA.map(([title, items]) => (
            <div key={title}>
              <h3 className="mt-0 mb-3">{title}</h3>
              <ul className="list-none gap-0 p-0">
                {items.map((item) => (
                  <li key={item} className="border-t border-line py-3">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p>
          Motivul ține de gen dacă articolul arată cel puțin un semn: autorul o hărțuise, o amenințase sau o agresase înainte; ea îl refuzase;
          a fost agresată sexual, sechestrată, exploatată sau mutilată; lucra în industria sexului; trupul ei a fost lăsat într-un loc public;
          a fost atacată pentru că este femeie. Dacă nu se știe cine este autorul și nu apare niciun semn, așteptăm informații noi.
        </p>
        <p>
          Numărăm și cazurile pe care inițiativa civică{" "}
          <a href="https://www.instagram.com/stop.femicidelor/" target="_blank" rel="noopener noreferrer">
            Stop Femicidelor
            <span className="sr-only"> (se deschide într-o filă nouă)</span>
          </a>{" "}
          le consideră femicide, chiar dacă articolul nu arată aceste semne. Și ele au ca sursă un articol din presă. Pentru 2025 am folosit{" "}
          <a href={SCENA9_URL} target="_blank" rel="noopener noreferrer">
            lista publicată de Scena9
            <span className="sr-only"> (se deschide într-o filă nouă)</span>
          </a>
          , făcută și cu datele lor.
        </p>
        <p>
          Clasificarea este editorială, nu juridică. „Autor” este persoana pe care presa o numește autor sau suspect. Orice persoană este
          considerată nevinovată până la o hotărâre definitivă.
        </p>
        <p>Numărăm și cazurile aflate în anchetă. Dacă aflăm că nu a fost femicid, corectăm sau scoatem cazul.</p>
      </ArticleSection>

      <ArticleSection id="data" title="Ce dată folosim?">
        <p>
          Folosim data incidentului. Dacă victima a murit mai târziu, rămâne data atacului. Dacă data lipsește, folosim data articolului și scriem
          asta lângă caz.
        </p>
      </ArticleSection>

      <ArticleSection id="automatizare" title="Cum găsim cazurile?">
        <ol className="list-none gap-0 p-0">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-y-1 border-t border-line py-5 sm:grid-cols-[2.25rem_7.5rem_minmax(0,1fr)]">
              <span aria-hidden className="font-display text-[1.375rem] text-accent">
                {i + 1}
              </span>
              <h3 className="mt-0">{title}</h3>
              <p className="col-start-2 sm:col-start-3">{text}</p>
            </li>
          ))}
        </ol>
        <p>
          Programul se numește FemicidBot. Respectă regulile fiecărui site (robots.txt), face pauze între cereri și nu ocolește articolele cu
          plată. Nu păstrăm textul articolelor.
        </p>
      </ArticleSection>

      <ArticleDetails id="nu-se-stie" title="Ce înseamnă „nu se știe”?">
        <p>
          Înseamnă că articolul nu spune asta. Nu ghicim și nu numărăm o informație lipsă ca „nu”. De aceea scriem mereu din câte cazuri cu
          informație este calculată o cifră.
        </p>
        <p>Dacă nu știm județul, cazul intră în total, dar nu apare pe hartă.</p>
        <p>
          Uneori apare „1–2” în loc de cifra exactă: mereu pentru minori și în datele unui singur județ. Așa, nu scoatem în evidență o
          singură persoană.
        </p>
      </ArticleDetails>

      <ArticleDetails id="limite" title="Cum citim cifrele?">
        <ul>
          <li>
            Cifrele arată cazurile apărute în presă, nu toate cazurile din România. Căutăm în presa națională, deci un caz despre care scrie
            doar presa locală poate lipsi.
          </li>
          <li>Numerele sunt mici. O diferență între doi ani sau două județe poate fi întâmplătoare și nu arată un risc mai mare.</li>
          <li>Un an neterminat este comparat doar cu aceeași perioadă din anul dinainte.</li>
          <li>
            Nu este o statistică oficială. Alte liste pot avea alte cifre, pentru că folosesc alte surse sau altă definiție. De exemplu,{" "}
            <a href={LAW_URL} target="_blank" rel="noopener noreferrer">
              Legea nr. 53/2026
              <span className="sr-only"> (se deschide într-o filă nouă)</span>
            </a>{" "}
            numește femicid orice ucidere intenționată a unei femei, indiferent de autor.
          </li>
        </ul>
        <p>
          {meta.coverageStart && (
            <>
              Urmărim cazurile începând cu <time dateTime={meta.coverageStart}>{formatRomanianDate(meta.coverageStart)}</time>.{" "}
            </>
          )}
          Cifrele se pot descărca din <SiteLink href="/statistici">Statistici</SiteLink>. Când le folosești, scrie sursa și data la care le-ai luat,
          pentru că se schimbă când apar informații noi.
        </p>
      </ArticleDetails>

      <ArticleDetails id="surse" title="Surse și corecturi">
        <p>
          Fiecare caz trimite la articolul original. Când mai multe publicații scriu despre același caz, arătăm una singură, aleasă după o
          ordine stabilită de noi.
        </p>
        <p>Căutăm în peste 20 de publicații naționale, printre care {PUBLICATIONS}.</p>
        <p>
          Nu republicăm articolele și nu adăugăm fotografii, adrese sau nume. Despre minori scriem doar „sub 18 ani”. Titlul este însă cel al
          publicației și poate conține astfel de informații.
        </p>
        <p>
          <strong>Ai găsit o greșeală sau lipsește un caz?</strong>{" "}
          {contactEmail ? (
            <>
              Scrie-ne la <a href={`mailto:${contactEmail}`}>{contactEmail}</a>, dacă se poate cu o legătură către o sursă publică.
            </>
          ) : (
            "O adresă pentru corecturi va fi publicată aici înainte de lansare."
          )}
        </p>
        <p>
          Limitele județelor vin de la Natural Earth (domeniu public).
          {COUNTRIES.md.listed && (
            <>
              {" "}
              Harta Republicii Moldova este adaptată după{" "}
              <a href="https://mapsvg.com/maps/moldova" target="_blank" rel="noopener noreferrer">
                MapSVG
                <span className="sr-only"> (se deschide într-o filă nouă)</span>
              </a>{" "}
              (CC BY 4.0).
            </>
          )}
        </p>
      </ArticleDetails>

      <ArticleDetails id="despre" title="Cine face acest site?">
        <p>
          Femicid România este un proiect independent{operator && `, făcut de ${operator}`}, bazat doar pe informații publice. Adună cazurile la
          un loc, ca ele să nu rămână știri izolate.
        </p>
        <p>
          Nu reprezintă Guvernul, Poliția, o altă instituție publică sau o organizație neguvernamentală și nu are parteneri instituționali.
        </p>
        <p>
          {contactEmail ? (
            <>
              Contact: <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
            </>
          ) : (
            "Datele de contact vor fi publicate aici înainte de lansare."
          )}{" "}
          Dacă ești în pericol, sună la 112 sau vezi pagina <SiteLink href="/ajutor">Ai nevoie de ajutor?</SiteLink>
        </p>
      </ArticleDetails>

      <p className="border-t border-line pt-6 text-[0.9375rem] leading-6 text-muted">
        Ultima actualizare: <time dateTime={UPDATED_ON}>{formatRomanianDate(UPDATED_ON)}</time>.
      </p>
    </ArticlePage>
  );
}
