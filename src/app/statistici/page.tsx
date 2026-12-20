import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/layout/PlaceholderPage";

export const metadata: Metadata = {
  title: "Statistici",
  description: "Evoluția și distribuția cazurilor de femicid documentate în România.",
};

export default function StatisticsPage() {
  return (
    <PlaceholderPage
      title="Statistici"
      lead="Pagina de statistici este în pregătire. Va prezenta evoluția în timp și distribuția geografică a cazurilor documentate, împreună cu limitele datelor."
      plannedItems={[
        "Evoluția lunară și anuală a cazurilor documentate",
        "Distribuția pe județe, inclusiv raportată la populație, cu sursa datelor demografice",
        "Distribuția pe grupe de vârstă și după relația cu agresorul, cu acoperirea datelor lipsă",
        "Date agregate și anonimizate, descărcabile în format CSV",
      ]}
    />
  );
}
