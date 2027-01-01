import { ArticleDetails, ArticlePage, ArticleSection, type TocItem } from "@/components/layout/ArticlePage";
import { SiteLink } from "@/components/ui/SiteLink";
import { pageMetadata } from "@/lib/config/page-metadata";
import { getOperatorName } from "@/lib/config/site";
import { formatRomanianDate } from "@/lib/formatting/dates";

export const metadata = pageMetadata({
  title: "Confidențialitate",
  description: "Ce date păstrează Femicid România despre cazuri și cât timp, cine le primește și cum ceri o corectură. Vizitele sunt numărate fără cookie-uri.",
  canonical: "/confidentialitate",
});

const TOC: TocItem[] = [
  { id: "pe-scurt", label: "Pe scurt" },
  { id: "vizitatori", label: "Date despre vizitatori" },
  { id: "mesaje", label: "Mesajele primite" },
  { id: "cazuri", label: "Date despre cazuri" },
  { id: "articole", label: "Articole analizate" },
  { id: "firme", label: "Unde ajung datele" },
  { id: "echipa", label: "Echipa editorială" },
  { id: "pastrare", label: "Păstrarea datelor" },
  { id: "solicitari", label: "Cereri și corecturi" },
  { id: "operator", label: "Cine răspunde" },
];

const RETENTION: [term: string, description: string][] = [
  [
    "Cazuri publicate",
    "Cât timp funcționează site-ul, ca arhivă de interes public. Le corectăm când apar informații noi și le retragem dacă nu mai îndeplinesc criteriile.",
  ],
  ["Cazuri retrase", "Rămân în baza de date, nepublicate, ca decizia să poată fi verificată."],
  ["Articolele unui caz", "Cât timp este păstrat cazul: legătura, titlul, rezumatul, citatele scurte și informațiile extrase."],
  ["Articole respinse", "Cel mult 12 luni: legătura, titlul, motivul respingerii și informațiile extrase, ca decizia să poată fi verificată."],
  ["Articole găsite automat", "Până la decizie. Cele care nu au putut fi citite sunt șterse după 90 de zile, la fel și lista adreselor deja verificate."],
  ["Mesajele primite", "Cel mult 12 luni, împreună cu adresa de e-mail lăsată pentru răspuns."],
  ["Conturile echipei", "Sunt dezactivate când accesul nu mai este necesar. Jurnalul modificărilor rămâne cât timp funcționează site-ul."],
  ["Copii de siguranță", "Sunt criptate și se șterg după 30 de zile."],
  ["Numărul vizitelor", "Codul care deosebește vizitatorii expiră după o zi. Păstrăm doar totalurile."],
  ["Jurnale tehnice", "Scurt timp, la firmele care găzduiesc site-ul."],
];

/** Who else holds the data: the companies behind the site, each with what it does. */
const COMPANIES: [name: string, role: string][] = [
  ["Vercel", "găzduiește site-ul și numără vizitele."],
  ["Supabase", "ține baza de date, mesajele primite și conturile echipei, în Irlanda."],
  ["GitHub", "ține copiile de siguranță, criptate."],
  ["Anthropic", "analizează articolele cu inteligență artificială."],
];

/** Last change of this page. */
const UPDATED_ON = "2027-01-01";

export default function PrivacyPage() {
  const operator = getOperatorName();

  return (
    <ArticlePage
      eyebrow="Confidențialitate"
      title="Ce date păstrăm"
      lead={<p>Numărăm vizitele, dar nu aflăm cine ești. Mai jos scrie ce păstrăm despre cazuri și cât timp.</p>}
      toc={TOC}
    >
      <ArticleSection id="pe-scurt" title="Pe scurt">
        <ul>
          <li>
            Nu ai nevoie de cont și nu există abonamente. Singurul formular este cel de pe pagina <SiteLink href="/contact">Contact</SiteLink>.
          </li>
          <li>Nu folosim reclame, pixeli de urmărire sau module ale rețelelor sociale.</li>
          <li>Paginile publice nu setează cookie-uri, nici ca să numărăm vizitele.</li>
          <li>Fonturile, harta și datele vin direct de pe acest site, fără cereri către alte firme.</li>
        </ul>
      </ArticleSection>

      <ArticleSection id="vizitatori" title="Date despre vizitatori">
        <p>
          Numărăm vizitele ca să știm câți oameni ajung pe site. Folosim statisticile Vercel, firma care îl găzduiește. Pentru o vizită se
          notează prima pagină deschisă (fără filtre și fără ce ai căutat), ora, site-ul de pe care ai venit, țara, regiunea și orașul
          aproximative, tipul de dispozitiv, browserul și sistemul de operare.
        </p>
        <p>
          Vizitatorii sunt deosebiți printr-un cod calculat din datele cererii, care expiră după o zi. Statisticile nu conțin adresa IP și nici
          celelalte pagini pe care le citești. Vizitele la pagina <SiteLink href="/ajutor">Ai nevoie de ajutor?</SiteLink> nu sunt numărate.
        </p>
        <p>
          Filtrele alese în arhivă și în statistici sunt scrise în adresa paginii, ca să poți trimite linkul mai departe. Fișierul CSV din
          statistici este creat în browserul tău și conține doar numere pe categorii.
        </p>
        <p>
          Ca orice gazdă, Vercel notează pentru scurt timp datele tehnice ale fiecărei cereri (adresa IP, pagina cerută, tipul browserului),
          necesare pentru funcționare și securitate. Noi nu le folosim ca să aflăm cine vizitează site-ul.
        </p>
        <p>
          Articolele se deschid într-o filă nouă, iar celălalt site nu află de pe ce pagină ai venit. Acolo se aplică regulile acelui site.
        </p>
        <p>
          Pagina de ajutor nu cere nicio informație. Butonul „Ieșire rapidă” deschide un site neutru, dar nu șterge istoricul browserului. O
          fereastră privată (incognito) este mai sigură.
        </p>
      </ArticleSection>

      <ArticleSection id="mesaje" title="Mesajele primite">
        <p>
          Dacă ne scrii de pe pagina <SiteLink href="/contact">Contact</SiteLink>, păstrăm mesajul, ora la care l-ai trimis și adresa ta de
          e-mail, dacă ai lăsat-o. Le văd doar cei care administrează site-ul și le folosim doar ca să rezolvăm ce ne-ai scris. Nu apar pe
          site, nu ajung la inteligența artificială și sunt șterse după cel mult 12 luni.
        </p>
        <p>
          Ca să oprim mesajele trimise de programe, numărăm câte vin de la aceeași conexiune. Pentru asta păstrăm o zi un cod calculat din
          adresa IP, nu adresa însăși.
        </p>
      </ArticleSection>

      <ArticleDetails id="cazuri" title="Cum protejăm victimele și familiile lor?">
        <p>
          Folosim datele ca să informăm publicul despre femicide. Ele provin doar din surse publice și privesc victime, persoane suspectate și,
          uneori, rude.
        </p>
        <ul>
          <li>Nu adăugăm fotografii, adrese sau nume. Titlul unui articol poate însă conține un nume.</li>
          <li>
            Pe site, vârsta apare doar pe grupe, iar minorii apar doar ca „sub 18 ani”. Vârsta exactă rămâne în baza de date, nepublicată.
          </li>
          <li>În statistici, grupele foarte mici apar ca „1–2”, ca să nu scoatem în evidență o singură persoană.</li>
          <li>Un titlu care permite identificarea sau este senzațional poate fi înlocuit cu unul neutru.</li>
          <li>Nu creăm profiluri ale victimelor sau ale altor persoane.</li>
        </ul>
      </ArticleDetails>

      <ArticleDetails id="articole" title="Ce păstrăm din articolele analizate?">
        <p>
          Păstrăm legătura, titlul, publicația, data, rezumatul publicat de site și informațiile extrase, cu scurte citate ca dovezi. Nu
          păstrăm textul întreg. Pe site apar doar legătura, titlul, publicația și data unui singur articol pentru fiecare caz.
        </p>
        <p>
          Textul articolelor care par să descrie uciderea unei femei este trimis firmei Anthropic, care îl analizează cu inteligență
          artificială. Când verificăm dacă două cazuri sunt unul singur, îi trimitem și ce am notat despre ele. Nu sunt trimise date despre
          vizitatori. Vezi și <SiteLink href="/metodologie#automatizare">cum găsim cazurile</SiteLink>.
        </p>
      </ArticleDetails>

      <ArticleDetails id="firme" title="Ce firme primesc aceste date?">
        <ul>
          {COMPANIES.map(([name, role]) => (
            <li key={name}>
              <strong>{name}</strong> {role}
            </li>
          ))}
        </ul>
        <p>Unele au sediul în Statele Unite. Nu vindem datele și nu le dăm nimănui pentru reclame.</p>
      </ArticleDetails>

      <ArticleDetails id="echipa" title="Cine are acces la administrare?">
        <p>
          Doar echipa editorială, prin invitație și cu autentificare. Pentru fiecare cont păstrăm adresa de e-mail, numele afișat și rolul.
        </p>
        <p>La conectare, zona de administrare folosește cookie-uri de sesiune. Vizitatorii paginilor publice nu le primesc.</p>
        <p>
          Fiecare modificare a unui caz este notată într-un jurnal intern: cine, ce și când. Jurnalul nu este public, iar notele interne nu sunt
          copiate în el.
        </p>
      </ArticleDetails>

      <ArticleDetails id="pastrare" title="Cât timp păstrăm datele?">
        <dl>
          {RETENTION.map(([term, description]) => (
            <div key={term} className="grid gap-x-8 gap-y-1 border-t border-line py-4 first:border-t-0 first:pt-0 sm:grid-cols-[13rem_minmax(0,1fr)]">
              <dt className="text-[1.125rem] leading-7 text-ink">{term}</dt>
              <dd>{description}</dd>
            </div>
          ))}
        </dl>
      </ArticleDetails>

      <ArticleDetails id="solicitari" title="Cum ceri corectarea sau ștergerea unei informații?">
        <p>
          Dacă o informație te privește pe tine sau pe cineva apropiat, poți afla ce date avem și poți cere corectarea, anonimizarea,
          ștergerea sau retragerea lor. Poți cere și ca o persoană să verifice un caz publicat automat. Analizăm fiecare cerere, ținând cont
          de interesul public și de protecția persoanelor implicate, și răspundem în cel mult o lună.
        </p>
        <p>
          Scrie-ne de pe pagina <SiteLink href="/contact">Contact</SiteLink> și lasă o adresă de e-mail, ca să îți putem răspunde.
        </p>
        <p>
          Poți depune și o plângere la{" "}
          <a href="https://www.dataprotection.ro/" target="_blank" rel="noopener noreferrer">
            Autoritatea Națională de Supraveghere a Prelucrării Datelor cu Caracter Personal
            <span className="sr-only"> (se deschide într-o filă nouă)</span>
          </a>
          .
        </p>
      </ArticleDetails>

      <ArticleDetails id="operator" title="Cine răspunde de aceste date?">
        {operator ? (
          <p>
            Operatorul datelor este {operator}. Îi poți scrie de pe pagina <SiteLink href="/contact">Contact</SiteLink>.
          </p>
        ) : (
          <p>
            Această pagină este încă un proiect. Numele celui care răspunde de date, temeiul legal și perioadele de păstrare vor fi confirmate
            înainte de lansarea publică.
          </p>
        )}
      </ArticleDetails>

      <p className="border-t border-line pt-6 text-[0.9375rem] leading-6 text-muted">
        Ultima actualizare: <time dateTime={UPDATED_ON}>{formatRomanianDate(UPDATED_ON)}</time>.
      </p>
    </ArticlePage>
  );
}
