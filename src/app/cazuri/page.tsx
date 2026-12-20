import type { Metadata } from "next";
import { Suspense } from "react";
import { PlaceholderPage } from "@/components/layout/PlaceholderPage";
import { ArchiveContext } from "./ArchiveContext";

export const metadata: Metadata = {
  title: "Cazuri",
  description: "Arhiva cazurilor de femicid documentate în România, cu sursele originale.",
};

export default function CasesPage() {
  return (
    <PlaceholderPage
      title="Cazuri"
      lead="Arhiva completă a cazurilor documentate este în pregătire. Va putea fi căutată, filtrată și distribuită, iar fiecare caz va trimite către sursele publice originale."
      plannedItems={[
        "Căutare după titlul articolului, județ, localitate sau publicație, inclusiv fără diacritice",
        "Filtre după an, lună, județ, interval de date și alte clasificări verificate",
        "Linkuri care păstrează filtrele aplicate, de exemplu pentru un anumit județ și an",
        "Ordonare după cele mai recente sau cele mai vechi cazuri",
      ]}
    >
      <Suspense fallback={null}>
        <ArchiveContext />
      </Suspense>
    </PlaceholderPage>
  );
}
