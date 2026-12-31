import type { Metadata } from "next";
import Link from "next/link";
import { ArticleBox, ArticleDetails, ArticlePage, ArticleSection, type TocItem } from "@/components/layout/ArticlePage";
import { getContactEmail } from "@/lib/config/site";
import { getPublishedData } from "@/lib/data/published";
import { formatRomanianDate } from "@/lib/formatting/dates";

export const metadata: Metadata = {
  title: "Metodologie",
  description:
    "Cum numără Femicid România cazurile: ce este un caz, ce dată folosim, ce numărăm ca femicid, cum găsim cazurile și ce limite au cifrele.",
};

/** Primary reference for the definition (verified title, publishers, year). */
const UN_FRAMEWORK = {
  title:
    "Statistical framework for measuring the gender-related killings of women and girls (also referred to as “femicide/feminicide”)",
  url: "https://www.unodc.org/documents/data-and-analysis/statistics/Statistical_framework_femicide_2022.pdf",
};

/** `automatizare` is also the address the collecting program gives to publishers. */
const TOC: TocItem[] = [
  { id: "caz", label: "Cazuri și victime" },
  { id: "data", label: "Data incidentului" },
  { id: "nu-se-stie", label: "Informații lipsă" },
  { id: "surse", label: "Surse și corecturi" },
  { id: "femicid", label: "Ce este un femicid" },
  { id: "automatizare", label: "Cum găsim cazurile" },
  { id: "limite", label: "Cum citim cifrele" },
  { id: "despre", label: "Despre proiect" },
];

export default async function MethodologyPage() {
  const { meta } = await getPublishedData();
  const contactEmail = getContactEmail();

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

      <ArticleSection id="data" title="Ce dată folosim?">
        <p>Folosim data incidentului. Dacă aceasta lipsește, folosim data articolului și scriem asta lângă caz.</p>
      </ArticleSection>

      <ArticleDetails id="nu-se-stie" title="Ce înseamnă „nu se știe”?">
        <p>
          Înseamnă că articolele nu spun asta. Nu ghicim și nu numărăm o informație lipsă ca „nu”. De aceea scriem mereu din câte cazuri cu
          informație este calculată o cifră.
        </p>
        <p>
          Uneori apare „1–2” în loc de cifra exactă: mereu pentru minori și în datele unui singur județ. Așa, nimeni nu poate fi recunoscut
          dintr-un grup foarte mic.
        </p>
      </ArticleDetails>

      <ArticleDetails id="surse" title="Surse și corecturi">
        <p>
          Fiecare caz trimite la articolul original. Când mai multe publicații scriu despre același caz, arătăm una singură, de regulă pe cea
          mai de încredere.
        </p>
        <p>Nu republicăm articolele și nu publicăm fotografii ale victimelor, adrese, numele suspecților sau detalii despre minori.</p>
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
        <p>Limitele județelor de pe hartă vin de la Natural Earth (domeniu public).</p>
      </ArticleDetails>

      <ArticleDetails id="femicid" title="Ce numărăm ca femicid?">
        <p>
          Femicidul este uciderea intenționată a unei femei sau a unei fete din motive legate de gen. Folosim{" "}
          <a href={UN_FRAMEWORK.url} target="_blank" rel="noopener noreferrer" title={UN_FRAMEWORK.title}>
            definiția UNODC și UN Women
            <span className="sr-only"> (se deschide într-o filă nouă)</span>
          </a>
          , aprobată de Comisia de Statistică a ONU în 2022.
        </p>
        <p>Numărăm un caz când incidentul a avut loc în România, apare într-o sursă publică, iar autorul sau suspectul este:</p>
        <ul>
          <li>partenerul sau un fost partener al victimei;</li>
          <li>un membru al familiei;</li>
          <li>altcineva, dacă articolul arată că motivul ține de gen.</li>
        </ul>
        <p>
          Motivul ține de gen dacă autorul o hărțuise, o amenințase sau o agresase înainte ori dacă ea îl refuzase; dacă a fost agresată
          sexual, sechestrată, exploatată sau mutilată; dacă lucra în industria sexului; dacă trupul a fost lăsat într-un loc public; sau dacă a
          fost atacată pentru că este femeie.
        </p>
        <p>
          Numărăm și cazurile pe care inițiativa civică{" "}
          <a href="https://www.instagram.com/stop.femicidelor/" target="_blank" rel="noopener noreferrer">
            Stop Femicidelor
            <span className="sr-only"> (se deschide într-o filă nouă)</span>
          </a>{" "}
          le consideră femicide, chiar dacă articolul nu arată aceste semne. Și ele au ca sursă un articol din presă.
        </p>
        <p>În rest, nu numărăm accidentele, sinuciderile, tentativele la care victima a supraviețuit și omorurile fără niciunul dintre aceste semne.</p>
        <p>
          Clasificarea este editorială, nu juridică. Orice persoană suspectată beneficiază de prezumția de nevinovăție până la o hotărâre
          definitivă.
        </p>
      </ArticleDetails>

      <ArticleDetails id="automatizare" title="Cum găsim cazurile?">
        <p>
          Un program numit FemicidBot caută de mai multe ori pe zi articole noi în presa națională, pe site-urile unor instituții
          publice și în indexul de știri GDELT. Respectă regulile fiecărui site (robots.txt), face pauze între cereri și nu ocolește articolele
          cu plată.
        </p>
        <p>
          Articolele care par să descrie uciderea unei femei sunt citite de un model de inteligență artificială, de la firma Anthropic. El
          hotărăște dacă este vorba despre un femicid, după definiția de mai sus. Dacă da, cazul este publicat sau articolul este adăugat la
          cazul lui. Dacă nu, articolul este respins. Tot el unește cazurile care descriu același incident. Cazurile de pe lista Stop
          Femicidelor sunt adăugate de echipă și rămân pe site oricare ar fi răspunsul modelului.
        </p>
        <p>
          <strong>Cazurile nu sunt citite de o persoană înainte să apară pe site</strong> și pot conține greșeli. Echipa le verifică periodic și
          le corectează sau le scoate.
        </p>
        <p>
          Modelul trebuie să arate un citat din articol pentru fiecare informație; ce nu are citat rămâne „nu se știe”. Nu păstrăm textul
          articolelor, ci doar titlul, publicația, data, legătura și aceste citate scurte.
        </p>
      </ArticleDetails>

      <ArticleDetails id="limite" title="Cum citim cifrele?">
        <ul>
          <li>Cifrele arată cazurile apărute în presă, nu toate cazurile din România.</li>
          <li>
            Numerele sunt mici. O diferență între doi ani sau două județe poate fi întâmplătoare ori poate ține de felul în care scrie presa. Nu
            arată un risc mai mare.
          </li>
          <li>Un an neterminat este comparat doar cu aceeași perioadă din anul dinainte.</li>
          <li>Datele se schimbă când apar informații noi.</li>
          <li>Nu este o statistică oficială și poate diferi de datele instituțiilor.</li>
        </ul>
        {meta.coverageStart && (
          <p>
            Urmărim cazurile începând cu <time dateTime={meta.coverageStart}>{formatRomanianDate(meta.coverageStart)}</time>.
          </p>
        )}
      </ArticleDetails>

      <ArticleDetails id="despre" title="Cine face acest site?">
        <p>
          Femicid România este un proiect independent, bazat doar pe informații publice. Adună cazurile la un loc, cu aceeași metodă pentru
          fiecare, ca ele să nu rămână știri izolate.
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
          Dacă ești în pericol, sună la 112 sau vezi pagina <Link href="/ajutor">Ai nevoie de ajutor?</Link>
        </p>
      </ArticleDetails>
    </ArticlePage>
  );
}
