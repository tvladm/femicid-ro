import type { Metadata } from "next";
import Link from "next/link";
import { ArticleDetails, ArticlePage, ArticleSection, type TocItem } from "@/components/layout/ArticlePage";
import { getContactEmail } from "@/lib/config/site";

export const metadata: Metadata = {
  title: "Confidențialitate",
  description: "Ce date păstrează Femicid România (pe scurt: niciuna despre vizitatori), cum sunt tratate datele despre cazuri și cât timp sunt păstrate.",
};

const TOC: TocItem[] = [
  { id: "pe-scurt", label: "Pe scurt" },
  { id: "vizitatori", label: "Date despre vizitatori" },
  { id: "cazuri", label: "Date despre cazuri" },
  { id: "articole", label: "Articole analizate" },
  { id: "echipa", label: "Echipa editorială" },
  { id: "pastrare", label: "Păstrarea datelor" },
  { id: "solicitari", label: "Cereri și corecturi" },
  { id: "stadiu", label: "Stadiul documentului" },
];

const RETENTION: [term: string, description: string][] = [
  [
    "Cazuri publicate",
    "Cât timp funcționează site-ul, ca arhivă de interes public. Le corectăm când apar informații noi și le retragem dacă nu mai îndeplinesc criteriile.",
  ],
  ["Articole respinse", "Cel mult 12 luni: legătura, titlul, motivul respingerii și informațiile extrase, ca decizia să poată fi verificată."],
  ["Articole găsite automat", "Până la decizie. Cele care nu au putut fi citite sunt șterse după 90 de zile, la fel și lista adreselor deja verificate."],
  ["Cereri de corectare", "Până la rezolvare și cel mult 12 luni după aceea. Datele de contact nu sunt publicate și nu sunt folosite în alt scop."],
  ["Conturile echipei", "Sunt dezactivate când accesul nu mai este necesar. Jurnalul modificărilor rămâne cât timp funcționează site-ul."],
  ["Jurnale tehnice", "Cel mult 30 de zile, cu excepția cercetării unui incident de securitate."],
  ["Date despre vizitatori", "Nu sunt colectate."],
];

export default function PrivacyPage() {
  const contactEmail = getContactEmail();

  return (
    <ArticlePage
      eyebrow="Confidențialitate"
      title="Ce date păstrăm"
      lead={<p>Nu colectăm date despre cei care vizitează site-ul. Mai jos scrie ce păstrăm despre cazuri și cât timp.</p>}
      toc={TOC}
    >
      <ArticleSection id="pe-scurt" title="Pe scurt">
        <ul>
          <li>Nu ai nevoie de cont și nu există formulare sau abonamente.</li>
          <li>Nu folosim reclame, instrumente de analiză a traficului, pixeli de urmărire sau module ale rețelelor sociale.</li>
          <li>Paginile publice nu setează cookie-uri.</li>
          <li>Fonturile, harta și datele vin direct de pe acest site, fără cereri către alte firme.</li>
        </ul>
      </ArticleSection>

      <ArticleSection id="vizitatori" title="Date despre vizitatori">
        <p>
          Filtrele alese în arhivă și în statistici rămân doar în adresa paginii, ca să poți trimite linkul mai departe. Fișierul CSV din
          statistici este creat în browserul tău și conține doar numere pe categorii.
        </p>
        <p>
          Site-ul este găzduit de Vercel, iar baza de date este la Supabase, în Irlanda. Ca orice gazdă, ele pot păstra pentru scurt timp
          jurnale tehnice (de exemplu, adresa IP și tipul browserului), necesare pentru funcționare și securitate.
        </p>
        <p>
          Articolele se deschid într-o filă nouă, iar celălalt site nu află de pe ce pagină ai venit. Acolo se aplică regulile acelui site.
        </p>
        <p>
          Pagina <Link href="/ajutor">Ai nevoie de ajutor?</Link> nu cere nicio informație. Butonul „Ieșire rapidă” deschide un site neutru, dar
          nu șterge istoricul browserului. O fereastră privată (incognito) este mai sigură.
        </p>
      </ArticleSection>

      <ArticleDetails id="cazuri" title="Cum protejăm victimele și familiile lor?">
        <p>Informațiile despre cazuri provin doar din surse publice.</p>
        <ul>
          <li>Nu adăugăm fotografii, adrese sau nume. Titlul unui articol poate însă conține un nume.</li>
          <li>În datele noastre, vârsta apare doar pe grupe, iar minorii apar doar ca „sub 18 ani”.</li>
          <li>În statistici, grupele foarte mici apar ca „1–2”, ca nimeni să nu poată fi recunoscut.</li>
          <li>Un titlu care permite identificarea sau este senzațional poate fi înlocuit cu unul neutru.</li>
          <li>Nu creăm profiluri ale victimelor sau ale altor persoane.</li>
        </ul>
      </ArticleDetails>

      <ArticleDetails id="articole" title="Ce păstrăm din articolele analizate?">
        <p>
          Păstrăm legătura, titlul, publicația, data, rezumatul publicat de site și informațiile extrase, cu scurte citate ca dovezi. Nu
          păstrăm textul întreg. Aceste date nu sunt publice.
        </p>
        <p>
          Când analiza cu inteligență artificială este pornită, textul articolului, care este deja public, este trimis firmei Anthropic. Nu
          sunt trimise date despre vizitatori. Vezi și <Link href="/metodologie#automatizare">cum găsim cazurile</Link>.
        </p>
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
          Dacă o informație te privește pe tine sau pe cineva apropiat, poți cere corectarea, anonimizarea sau retragerea ei. Analizăm fiecare
          cerere, ținând cont de interesul public și de protecția persoanelor implicate.
        </p>
        {contactEmail ? (
          <p>
            Scrie-ne la <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
          </p>
        ) : (
          <p>O adresă de contact va fi publicată aici înainte de lansarea publică.</p>
        )}
      </ArticleDetails>

      <ArticleDetails id="stadiu" title="În ce stadiu este acest document?">
        <p>
          Este un proiect, versiunea din decembrie 2026. Perioadele de păstrare de mai sus sunt propuneri și vor fi confirmate înainte de
          lansarea publică.
        </p>
        <p>
          Textul nu este o evaluare juridică a conformității cu legislația privind protecția datelor. Evaluarea, inclusiv stabilirea operatorului
          de date și a temeiurilor legale, va fi făcută înainte de lansarea publică.
        </p>
      </ArticleDetails>
    </ArticlePage>
  );
}
