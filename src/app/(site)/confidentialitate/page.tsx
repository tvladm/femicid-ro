import type { Metadata } from "next";
import Link from "next/link";
import { ArticlePage, ArticleSection, type TocItem } from "@/components/layout/ArticlePage";
import { getContactEmail } from "@/lib/config/site";

export const metadata: Metadata = {
  title: "Confidențialitate",
  description: "Ce date colectează platforma Femicid România (pe scurt: niciuna despre vizitatori), cum sunt tratate datele despre cazuri și cât timp sunt păstrate.",
};

const TOC: TocItem[] = [
  { id: "pe-scurt", label: "Pe scurt" },
  { id: "vizitatori", label: "Date despre vizitatori" },
  { id: "ajutor", label: "Pagina de ajutor" },
  { id: "cazuri", label: "Date despre cazuri" },
  { id: "articole", label: "Articole analizate automat" },
  { id: "linkuri", label: "Linkuri externe" },
  { id: "echipa", label: "Echipa editorială" },
  { id: "pastrare", label: "Păstrarea datelor" },
  { id: "solicitari", label: "Solicitări și corecturi" },
  { id: "stadiu", label: "Stadiul acestei politici" },
];

export default function PrivacyPage() {
  const contactEmail = getContactEmail();

  return (
    <ArticlePage
      title="Confidențialitate"
      lead={<p>Cum tratează platforma datele vizitatorilor și informațiile despre cazurile documentate.</p>}
      meta="Proiect de politică, versiunea din decembrie 2026. Va fi revizuit înainte de lansarea publică."
      toc={TOC}
    >
      <ArticleSection id="pe-scurt" title="Pe scurt">
        <ul>
          <li>Nu există conturi pentru vizitatori, formulare sau abonamente.</li>
          <li>Nu folosim instrumente de analiză a traficului, publicitate, pixeli de urmărire sau rețele sociale încorporate.</li>
          <li>Paginile publice nu setează cookie-uri. Singurele cookie-uri sunt cele de sesiune ale echipei editoriale, folosite doar în zona de administrare.</li>
          <li>Fonturile, harta și datele sunt servite direct de site, fără cereri către servicii terțe.</li>
        </ul>
      </ArticleSection>

      <ArticleSection id="vizitatori" title="Date despre vizitatori">
        <p>
          Platforma nu colectează și nu stochează date personale despre vizitatori. Filtrele din arhivă și din statistici sunt păstrate doar în
          adresa paginii (URL), pentru ca legăturile să poată fi distribuite; ele nu sunt trimise nicăieri altundeva.
        </p>
        <p>
          Fișierul CSV din pagina de statistici este generat direct în browser și conține doar date agregate (numere pe categorii), nu cazuri
          individuale.
        </p>
        <p>
          Ca orice site, platforma va fi găzduită de un furnizor de servicii de găzduire, care poate păstra temporar jurnale tehnice ale
          serverului (de exemplu, adresa IP și tipul browserului), necesare pentru funcționare și securitate. Furnizorul nu a fost încă ales;
          numele lui și perioada de păstrare a jurnalelor vor fi indicate aici înainte de lansare.
        </p>
      </ArticleSection>

      <ArticleSection id="ajutor" title="Pagina de ajutor">
        <p>
          Pagina{" "}
          <Link href="/ajutor" className="link-underline text-burgundy hover:text-burgundy-dark">
            Ai nevoie de ajutor?
          </Link>{" "}
          nu conține niciun instrument de urmărire și nu cere nicio informație. Butonul de ieșire rapidă deschide un site neutru, dar nu șterge
          istoricul browserului și nu garantează confidențialitatea. Pentru mai multă siguranță, poți folosi o fereastră privată
          (incognito) sau poți șterge manual istoricul.
        </p>
      </ArticleSection>

      <ArticleSection id="cazuri" title="Date despre cazuri">
        <p>Informațiile despre cazuri provin exclusiv din surse publice. Pentru a proteja victimele, familiile lor și alte persoane implicate:</p>
        <ul>
          <li>nu publicăm fotografii ale victimelor, adrese sau numele suspecților;</li>
          <li>nu publicăm detalii despre minori; vârsta victimelor apare doar pe grupe, iar minorii apar doar ca „sub 18 ani”;</li>
          <li>în statistici, grupele foarte mici sunt afișate ca interval („1–2”) pentru a nu permite identificarea;</li>
          <li>titlurile care conțin detalii de identificare sau formulări senzaționale sunt înlocuite cu un titlu editorial neutru;</li>
          <li>nu creăm profiluri ale victimelor sau ale altor persoane.</li>
        </ul>
      </ArticleSection>

      <ArticleSection id="articole" title="Articole analizate automat">
        <p>
          Platforma caută automat articole în surse publice de știri (fluxuri RSS, fișiere sitemap, indexul GDELT; vezi{" "}
          <Link href="/despre#automatizare" className="link-underline text-burgundy hover:text-burgundy-dark">
            Despre proiect
          </Link>
          ). Pentru fiecare articol găsit se păstrează intern doar legătura, titlul, publicația, data, rezumatul publicat de site și informațiile
          extrase, cu scurte citate ca dovezi. Textul integral nu este stocat. Aceste date nu sunt publice.
        </p>
        <p>
          Dacă echipa activează analiza cu un model de limbaj, textul articolelor analizate (care este deja public) este trimis furnizorului
          acelui serviciu (în prezent, Anthropic). Nu sunt trimise date despre vizitatori.
        </p>
      </ArticleSection>

      <ArticleSection id="linkuri" title="Linkuri externe">
        <p>
          Titlurile cazurilor trimit către articolele originale de pe alte site-uri. Linkurile se deschid într-o filă nouă și nu transmit
          site-ului de destinație pagina de pe care ai venit. Odată ajuns acolo, se aplică politica de confidențialitate a acelui site.
        </p>
      </ArticleSection>

      <ArticleSection id="echipa" title="Echipa editorială">
        <p>
          Cazurile sunt adăugate de membri ai echipei editoriale sau publicate automat de analiza cu inteligență artificială și verificate
          ulterior de echipă, într-o zonă de administrare separată, accesibilă doar prin invitație și cu autentificare. Pentru fiecare cont păstrăm adresa de e-mail, numele afișat și rolul.
        </p>
        <p>
          La conectare se setează cookie-uri de sesiune, necesare autentificării, valabile doar în zona de administrare; vizitatorii paginilor
          publice nu le primesc. Fiecare modificare a unui caz este înregistrată într-un jurnal intern (cine, ce și când), pentru ca
          corecturile să poată fi urmărite. Jurnalul nu este public, iar notele interne ale echipei nu sunt copiate în el.
        </p>
      </ArticleSection>

      <ArticleSection id="pastrare" title="Păstrarea datelor">
        <p>Propunere de politică de păstrare, care va fi confirmată înainte de lansarea publică:</p>
        <dl className="mt-2 divide-y divide-line border-y border-line">
          {[
            [
              "Cazuri publicate",
              "Păstrate cât timp funcționează platforma, ca arhivă de interes public. Sunt actualizate sau corectate când apar informații noi. Un caz care nu mai îndeplinește criteriile este retras din paginile publice.",
            ],
            [
              "Articole evaluate și respinse",
              "Doar legătura, titlul și motivul respingerii, cel mult 12 luni, pentru a evita reevaluarea repetată; informațiile extrase automat sunt șterse la respingere. Conținutul integral al articolelor nu este stocat.",
            ],
            [
              "Articole găsite automat",
              "Până la decizia echipei editoriale. Articolele care nu au putut fi procesate sunt șterse după 90 de zile, iar lista adreselor deja verificate din fluxuri după 90 de zile.",
            ],
            [
              "Solicitări de corectare",
              "Păstrate până la rezolvare și cel mult 12 luni după aceea, pentru evidența modificărilor. Datele de contact ale persoanei care trimite solicitarea nu sunt publicate și nu sunt folosite în alt scop.",
            ],
            [
              "Conturile echipei și jurnalul modificărilor",
              "Conturile sunt dezactivate când accesul nu mai este necesar. Jurnalul modificărilor este păstrat cât timp funcționează platforma, pentru trasabilitatea corecturilor.",
            ],
            ["Jurnale tehnice ale serverului", "Cel mult 30 de zile, cu excepția situațiilor în care sunt necesare pentru investigarea unui incident de securitate."],
            ["Date despre vizitatori", "Nu sunt colectate."],
          ].map(([term, desc]) => (
            <div key={term} className="grid gap-1 py-3 sm:grid-cols-[15rem_minmax(0,1fr)] sm:gap-6">
              <dt className="text-[1rem] font-medium text-ink">{term}</dt>
              <dd className="text-[0.9375rem] leading-relaxed text-ink-2">{desc}</dd>
            </div>
          ))}
        </dl>
      </ArticleSection>

      <ArticleSection id="solicitari" title="Solicitări și corecturi">
        <p>
          Dacă o informație publicată te privește direct sau privește o persoană apropiată, poți cere corectarea, anonimizarea sau retragerea
          ei. Fiecare solicitare este analizată, ținând cont de interesul public al informației și de protecția persoanelor implicate.
        </p>
        {contactEmail ? (
          <p>
            Solicitările pot fi trimise la <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
          </p>
        ) : (
          <p>O adresă de contact pentru aceste solicitări va fi publicată înainte de lansarea publică a platformei.</p>
        )}
      </ArticleSection>

      <ArticleSection id="stadiu" title="Stadiul acestei politici">
        <p>
          Acest text descrie funcționarea actuală a platformei și intențiile pentru lansare. Nu reprezintă o evaluare juridică a conformității
          cu legislația privind protecția datelor. O astfel de evaluare, inclusiv identificarea operatorului de date și a temeiurilor legale,
          va fi făcută înainte ca platforma să publice date reale.
        </p>
      </ArticleSection>
    </ArticlePage>
  );
}
