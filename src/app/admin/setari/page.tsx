import type { Metadata } from "next";
import { SettingsForm } from "@/components/admin/SettingsForm";
import { AdminPage, Alert, PageHeading } from "@/components/admin/ui";
import { getDatasetSettings } from "@/lib/admin/settings";
import { requireAdmin } from "@/lib/auth/session";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Setări" };

export default async function SettingsPage() {
  await requireAdmin("admin");
  const settings = await getDatasetSettings();
  const byYear = new Map<number, string[]>();
  for (const g of settings.coverageGaps) byYear.set(g.year, [...(byYear.get(g.year) ?? []), g.countyCode]);
  const gapsText = [...byYear.entries()].map(([y, codes]) => `${y}: ${codes.join(", ")}`).join("\n");
  return (
    <AdminPage narrow>
      <PageHeading title="Setările setului de date" lead="Informații despre acoperirea monitorizării, afișate pe site lângă statistici." />
      <div className="mt-6 grid gap-6">
        <Alert tone={settings.kind === "demo" ? "error" : "info"}>
          {settings.kind === "demo"
            ? "Această bază de date conține date demonstrative fictive. Site-ul o afișează doar cu FEMICID_DATA_SOURCE=database-demo, marcată ca demonstrativă."
            : "Această bază de date conține setul de date real (FEMICID_DATA_SOURCE=database)."}
        </Alert>
        <SettingsForm coverageStart={settings.coverageStart} coverageGaps={gapsText} />
      </div>
    </AdminPage>
  );
}
