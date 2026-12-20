import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/layout/PlaceholderPage";

export const metadata: Metadata = {
  title: "Despre proiect",
  description: "Misiunea, metodologia și limitele proiectului Femicid România.",
};

export default function AboutPage() {
  return (
    <PlaceholderPage
      title="Despre proiect"
      lead="Femicid România este o inițiativă independentă de monitorizare, bazată exclusiv pe informații publice. Nu reprezintă o instituție publică, poliția sau o organizație neguvernamentală. Pagina completă despre proiect și metodologie este în pregătire."
      plannedItems={[
        "Misiunea proiectului și definiția femicidului folosită",
        "Cum colectăm și verificăm informațiile, inclusiv rolul verificării umane",
        "Metodologia de clasificare, cu criterii clare de includere și excludere, bazată pe cadrele statistice internaționale",
        "Limitele datelor și diferența față de statisticile oficiale",
        "Cum poate fi solicitată o corectare",
      ]}
    >
      <section id="metodologie" aria-labelledby="metodologie-titlu" className="mt-8 scroll-mt-28">
        <h2 id="metodologie-titlu" className="font-serif text-[1.5rem] font-normal text-ink">
          Principii de lucru
        </h2>
        <p className="mt-3 text-[1rem] leading-relaxed text-ink-2">
          Fiecare caz publicat trebuie să poată fi urmărit până la cel puțin o sursă publică originală. Un incident relatat de mai
          multe publicații este numărat o singură dată. Informațiile necunoscute rămân marcate ca necunoscute și nu sunt deduse.
          Cifrele reprezintă cazurile documentate, nu totalul cazurilor reale.
        </p>
      </section>
    </PlaceholderPage>
  );
}
