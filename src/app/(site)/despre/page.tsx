import type { Metadata } from "next";
import Link from "next/link";
import { ArticlePage, ArticleSection, type TocItem } from "@/components/layout/ArticlePage";
import { getContactEmail, isDemoMode } from "@/lib/config/site";
import { getPublishedData } from "@/lib/data/published";
import { formatRomanianDate } from "@/lib/formatting/dates";

export const metadata: Metadata = {
  title: "Despre proiect",
  description:
    "Misiunea, definiția femicidului, metodologia de clasificare, procesul de verificare și limitele datelor platformei Femicid România.",
};

/** Primary reference for the classification methodology (verified title, publishers, year). */
const UN_FRAMEWORK = {
  title:
    "Statistical framework for measuring the gender-related killings of women and girls (also referred to as “femicide/feminicide”)",
  publishers: "UNODC și UN Women",
  year: 2022,
  url: "https://www.unodc.org/documents/data-and-analysis/statistics/Statistical_framework_femicide_2022.pdf",
};

const TOC: TocItem[] = [
  { id: "misiune", label: "Misiunea proiectului" },
  { id: "ce-este-femicidul", label: "Ce este femicidul?" },
  { id: "de-ce", label: "De ce monitorizăm aceste cazuri?" },
  { id: "colectare", label: "Cum colectăm informațiile?" },
  { id: "metodologie", label: "Metodologia de clasificare" },
  { id: "automatizare", label: "Căutarea automată a articolelor" },
  { id: "inteligenta-artificiala", label: "Cum folosim inteligența artificială?" },
  { id: "verificare", label: "Procesul de verificare" },
  { id: "limite", label: "Limitările datelor" },
  { id: "surse", label: "Surse" },
  { id: "corectari", label: "Solicită o corectare" },
  { id: "contact", label: "Contact" },
];

export default async function AboutPage() {
  const { meta } = await getPublishedData();
  const demo = isDemoMode();
  const contactEmail = getContactEmail();

  return (
    <ArticlePage
      title="Despre proiect"
      lead={
        <p>
          Femicid România este o inițiativă independentă de monitorizare, bazată exclusiv pe informații publice. Proiectul nu reprezintă
          Guvernul României, Poliția, o altă instituție publică sau o organizație neguvernamentală și nu are parteneriate sau afilieri
          instituționale.
        </p>
      }
      toc={TOC}
    >
      {demo && (
        <p className="mb-10 border-l-2 border-burgundy/60 pl-4 text-[0.9375rem] leading-relaxed">
          <strong>Versiune demonstrativă.</strong> Toate cazurile, titlurile și publicațiile afișate în prezent pe platformă sunt fictive și
          servesc doar la testarea interfeței. Metodologia de mai jos descrie modul în care vor fi tratate datele reale.
        </p>
      )}

      <ArticleSection id="misiune" title="Misiunea proiectului">
        <p>
          Platforma documentează cazurile de femicid relatate public în România și le face ușor de consultat: pe o hartă a județelor, într-o
          arhivă care trimite către sursele originale și în statistici care își explică limitele.
        </p>
        <p>
          Scopul este ca aceste cazuri să nu rămână știri izolate. Adunate la un loc, cu aceeași metodă aplicată fiecărui caz, ele pot sprijini
          jurnaliști, cercetători, organizații și cetățeni care vor să înțeleagă amploarea fenomenului și să discute prevenirea lui pe baza
          datelor.
        </p>
      </ArticleSection>

      <ArticleSection id="ce-este-femicidul" title="Ce este femicidul?">
        <p>
          Femicidul este uciderea intenționată a unei femei sau a unei fete din motive legate de gen. Cel mai adesea, autorul este partenerul
          actual sau un fost partener al victimei ori un membru al familiei.
        </p>
        <p>
          Platforma folosește drept referință cadrul statistic elaborat de UNODC (Biroul Națiunilor Unite pentru Droguri și Criminalitate) și
          UN Women, aprobat de Comisia de Statistică a ONU în martie 2022. Cadrul definește uciderile de femei și fete legate de gen ca
          omucideri intenționate cu victime de sex feminin, grupate în trei categorii:
        </p>
        <ol className="list">
          <li>
            <strong>ucideri comise de partenerul intim</strong> actual sau de un fost partener;
          </li>
          <li>
            <strong>ucideri comise de alți membri ai familiei</strong>;
          </li>
          <li>
            <strong>ucideri comise de alți autori</strong>, cunoscuți sau necunoscuți victimei, atunci când modul de operare sau contextul
            indică o motivație legată de gen. Pentru această categorie, cadrul prevede opt criterii, dintre care cel puțin unul trebuie să fie
            îndeplinit.
          </li>
        </ol>
        <p>
          Prin urmare, nu orice omucidere a unei femei este clasificată drept femicid. Uciderile comise de alte persoane decât partenerii sau
          membrii familiei sunt incluse doar când informațiile publice arată că sunt îndeplinite criteriile cadrului.
        </p>
      </ArticleSection>

      <ArticleSection id="de-ce" title="De ce monitorizăm aceste cazuri?">
        <p>
          Informațiile despre femicid sunt răspândite în articole de presă și comunicate separate, iar datele publice agregate sunt greu de
          găsit și de comparat. Un registru transparent, cu surse verificabile pentru fiecare caz, ajută la:
        </p>
        <ul>
          <li>observarea tiparelor recurente, de exemplu violența anterioară sau existența unui ordin de protecție;</li>
          <li>informarea dezbaterii publice cu cifre a căror proveniență poate fi verificată;</li>
          <li>păstrarea memoriei cazurilor, fără senzaționalism și cu respect pentru victime și familiile lor.</li>
        </ul>
      </ArticleSection>

      <ArticleSection id="colectare" title="Cum colectăm informațiile?">
        <p>
          Sunt folosite doar informații publice: articole de presă, comunicate ale instituțiilor și alte surse accesibile oricui. Pentru fiecare
          caz sunt păstrate legăturile către articolele originale, iar titlul afișat este titlul articolului principal (sau un titlu editorial
          neutru, când originalul conține detalii de identificare sau formulări senzaționale).
        </p>
        <p>
          Un incident relatat de mai multe publicații este înregistrat o singură dată. Arhiva trimite către un singur articol pentru fiecare
          caz, de regulă al publicației considerate cea mai de încredere dintre cele care au relatat incidentul. Informațiile pe care sursele nu le
          precizează rămân marcate ca necunoscute: nu sunt deduse și nu sunt completate prin presupuneri.
        </p>
        <p>
          Platforma nu publică fotografii ale victimelor, adrese, nume ale suspecților sau detalii despre minori și nu creează profiluri ale
          persoanelor implicate.
        </p>
      </ArticleSection>

      <ArticleSection id="metodologie" title="Metodologia de clasificare">
        <h3>Criterii de includere</h3>
        <p>Un caz este publicat și numărat în statistici doar dacă sunt îndeplinite toate condițiile de mai jos:</p>
        <ol className="list">
          <li>victima este o femeie sau o fată, de orice vârstă;</li>
          <li>decesul a fost cauzat de o faptă intenționată a altei persoane, inclusiv lovituri sau alte violențe care au dus la moarte, potrivit surselor;</li>
          <li>incidentul a avut loc în România, la data de începere a monitorizării sau după aceasta;</li>
          <li>
            autorul este partenerul actual sau un fost partener, un membru al familiei ori un alt autor, caz în care este îndeplinit cel puțin
            unul dintre criteriile de motivație legată de gen din cadrul statistic ONU;
          </li>
          <li>informațiile pot fi verificate în cel puțin o sursă publică, care este citată.</li>
        </ol>

        <h3>Criterii de excludere</h3>
        <ul>
          <li>decesele accidentale sau cauzate din culpă, de exemplu în accidente rutiere;</li>
          <li>sinuciderile, inclusiv cele precedate de violență domestică;</li>
          <li>omuciderile comise de alți autori decât partenerii sau membrii familiei, fără indicii de motivație legată de gen;</li>
          <li>incidentele petrecute în afara României;</li>
          <li>relatările neconfirmate, zvonurile și informațiile care nu pot fi atribuite unei surse.</li>
        </ul>

        <h3>Statusuri de clasificare</h3>
        <p>Fiecare incident identificat primește unul dintre următoarele statusuri. Doar primul este publicat pe hartă, în arhivă și în statistici.</p>
        <dl className="mt-2 divide-y divide-line border-y border-line">
          {[
            ["Îndeplinește criteriile publicate", "Incidentul corespunde tuturor criteriilor de includere. Este publicat și numărat."],
            ["Necesită verificare suplimentară", "Informațiile disponibile sunt contradictorii sau incomplete. Nu este publicat până la clarificare."],
            ["Informații insuficiente", "Sursele nu permit stabilirea criteriilor (de exemplu, relația cu autorul sau intenția). Nu este publicat; este reevaluat dacă apar informații noi."],
            ["Exclus", "Incidentul nu corespunde criteriilor sau se încadrează într-un criteriu de excludere. Nu este publicat."],
          ].map(([term, desc]) => (
            <div key={term} className="grid gap-1 py-3 sm:grid-cols-[15rem_minmax(0,1fr)] sm:gap-6">
              <dt className="text-[1rem] font-medium text-ink">{term}</dt>
              <dd className="text-[0.9375rem] leading-relaxed text-ink-2">{desc}</dd>
            </div>
          ))}
        </dl>

        <h3>Clasificare editorială, nu încadrare juridică</h3>
        <p>
          Clasificarea de pe această platformă este editorială și statistică. Ea nu reprezintă o încadrare juridică a faptei și nici o
          constatare a vinovăției cuiva. Persoanele suspectate beneficiază de prezumția de nevinovăție până la o hotărâre definitivă, iar
          platforma nu face determinări juridice privind persoane individuale. Statutul procedural al unui caz (anchetă, trimitere în judecată,
          condamnare) poate diferi de clasificarea editorială și nu o schimbă automat.
        </p>

        <h3>Date și perioade</h3>
        <p>
          Cazurile sunt atribuite datei incidentului. Când aceasta nu este cunoscută, se folosește data primei publicări, iar cazul este marcat
          vizibil cu „Data incidentului necunoscută”; data publicării nu înlocuiește niciodată în mod tacit data incidentului.
          {meta.coverageStart && (
            <>
              {" "}
              Monitorizarea sistematică începe la <time dateTime={meta.coverageStart}>{formatRomanianDate(meta.coverageStart)}</time>.
            </>
          )}
        </p>
      </ArticleSection>

      <ArticleSection id="automatizare" title="Căutarea automată a articolelor">
        <p>
          Pentru a nu rata cazuri, platforma verifică periodic surse publice alese de echipa editorială: fluxurile RSS și fișierele sitemap ale
          unor publicații naționale și regionale, paginile de știri ale unor instituții publice și indexul public de știri GDELT. Poate căuta
          și în arhivele acestor surse, pentru cazuri relatate în anii trecuți. Sunt reținute doar articolele care par să descrie uciderea unei
          femei; celelalte sunt ignorate.
        </p>
        <p>
          Programul care citește paginile se identifică drept <code>FemicidBot</code>. Respectă fișierul robots.txt al fiecărui site, face pauze
          între cereri către același site, folosește cereri condiționate (nu descarcă din nou un flux nemodificat) și nu ocolește conținutul cu
          acces restricționat sau abonament. Textul articolelor este folosit doar temporar, pentru analiză, și nu este stocat sau republicat;
          se păstrează titlul, publicația, data, legătura și scurte citate care justifică informațiile extrase.
        </p>
        <p>
          Articolele găsite automat sunt analizate cu inteligență artificială, iar decizia analizei este aplicată automat: când stabilește
          că un articol relatează un femicid, după criteriile de includere de mai sus, cazul este publicat; când articolul privește un caz deja
          înregistrat, este adăugat la acel caz, astfel încât un incident relatat de mai multe publicații rămâne un singur caz. Articolele
          care nu descriu un femicid după aceste criterii, tentativele (victima a supraviețuit) și relatările despre cazuri anterioare perioadei acoperite sunt
          respinse automat. La cererea echipei, analiza compară și cazurile deja publicate între ele și le unește pe cele care descriu
          același incident. Doar articolele pe care analiza cu inteligență artificială nu le poate evalua ajung la o persoană din echipa
          editorială. Echipa verifică periodic cazurile publicate automat și le corectează sau le retrage pe cele greșite.
        </p>
      </ArticleSection>

      <ArticleSection id="inteligenta-artificiala" title="Cum folosim inteligența artificială?">
        <p>
          Fiecare articol găsit este analizat automat: dacă descrie un femicid, data incidentului, județul, relația cu autorul și dacă
          același incident a mai fost înregistrat. În limitele unui buget lunar, analiza este făcută de un model de limbaj (în prezent, de la
          furnizorul Anthropic); textul articolului este trimis furnizorului pentru analiză. Când bugetul lunar este epuizat, articolele
          așteaptă analiza. Dacă analiza cu inteligență artificială este dezactivată, se folosesc reguli fixe, ale căror rezultate sunt doar
          propuneri: ele nu publică și nu resping nimic singure.
        </p>
        <p>
          Instrumentele automate pot greși: pot interpreta greșit un text, pot confunda persoane sau pot omite nuanțe. Cazurile publicate
          automat nu au fost citite de o persoană înainte de publicare și pot conține erori până la verificare. De aceea, fiecare informație
          propusă trebuie însoțită de un citat din articol (citatele care nu pot fi regăsite în text sunt eliminate), iar informațiile care
          nu sunt afirmate explicit rămân necunoscute. Regulile de analiză au o versiune, iar fiecare rezultat păstrează versiunea și metoda
          folosită.
        </p>
      </ArticleSection>

      <ArticleSection id="verificare" title="Procesul de verificare">
        <ol className="list">
          <li>Sursele sunt citite integral, iar informațiile sunt comparate între articole.</li>
          <li>Se verifică dacă incidentul nu a fost deja înregistrat, pentru a evita dublarea.</li>
          <li>Se aplică criteriile de includere și excludere și se stabilește statusul.</li>
          <li>Se completează doar câmpurile confirmate de surse; restul rămân necunoscute.</li>
          <li>Cazurile publicate sunt actualizate când apar informații noi sau corecturi justificate.</li>
        </ol>
      </ArticleSection>

      <ArticleSection id="limite" title="Limitările datelor">
        <ul>
          <li>
            <strong>Cazurile documentate nu sunt totalul cazurilor.</strong> Platforma include doar ce a fost relatat public. Unele incidente nu
            ajung în presă sau sunt relatate fără detaliile necesare clasificării.
          </li>
          <li>
            <strong>Acoperirea presei diferă între județe și de la un an la altul.</strong> Diferențele dintre județe pot reflecta acoperirea
            mediatică, nu doar frecvența reală a cazurilor.
          </li>
          <li>
            <strong>Numerele sunt mici.</strong> Variațiile de la un an la altul sau dintre județe nu indică neapărat o tendință sau o diferență
            de risc.
          </li>
          <li>
            <strong>Informațiile lipsesc adesea.</strong> Vârsta, relația cu autorul sau existența violenței anterioare nu sunt mereu relatate;
            statisticile arată de fiecare dată câte cazuri au informația disponibilă.
          </li>
          <li>
            <strong>Datele se pot schimba.</strong> Informațiile noi pot modifica clasificarea sau detaliile unui caz.
          </li>
          <li>
            <strong>Nu este o statistică oficială.</strong> Cifrele nu înlocuiesc datele instituțiilor și pot diferi de acestea, din cauza
            definițiilor și surselor diferite.
          </li>
        </ul>
      </ArticleSection>

      <ArticleSection id="surse" title="Surse">
        <ul>
          <li>
            {UN_FRAMEWORK.publishers} ({UN_FRAMEWORK.year}),{" "}
            <a href={UN_FRAMEWORK.url} target="_blank" rel="noopener noreferrer">
              <cite>{UN_FRAMEWORK.title}</cite>
              <span className="sr-only"> (se deschide într-o filă nouă)</span>
            </a>
            . Aprobat de Comisia de Statistică a ONU în martie 2022.
          </li>
          <li>Sursa fiecărui caz este indicată direct în arhivă, printr-o legătură către articolul original.</li>
          <li>Limitele județelor de pe hartă: Natural Earth (domeniu public).</li>
        </ul>
      </ArticleSection>

      <ArticleSection id="corectari" title="Solicită o corectare">
        <p>
          Dacă un caz conține o eroare, dacă o informație este incompletă sau dacă un caz lipsește, semnalarea ajută la corectarea datelor.
          Includeți, dacă este posibil, legătura către o sursă publică. Nu trimiteți date personale despre victime sau despre alte persoane
          decât cele strict necesare.
        </p>
        {contactEmail ? (
          <p>
            Corecturile pot fi trimise la <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
          </p>
        ) : (
          <p>
            Un formular și o adresă de contact pentru corecturi vor fi publicate înainte de lansarea publică a platformei.
          </p>
        )}
      </ArticleSection>

      <ArticleSection id="contact" title="Contact">
        {contactEmail ? (
          <p>
            Pentru întrebări despre proiect: <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
          </p>
        ) : (
          <p>Datele de contact ale proiectului nu au fost încă publicate.</p>
        )}
        <p>
          Dacă ești în pericol sau cunoști pe cineva care are nevoie de ajutor, consultă pagina{" "}
          <Link href="/ajutor" className="link-underline text-burgundy hover:text-burgundy-dark">
            Ai nevoie de ajutor?
          </Link>
          . În caz de urgență, sună la 112.
        </p>
      </ArticleSection>
    </ArticlePage>
  );
}
