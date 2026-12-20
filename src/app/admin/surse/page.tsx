import type { Metadata } from "next";
import Link from "next/link";
import { FlashMessage } from "@/components/admin/FlashMessage";
import { AdminPage, Alert, BUTTON, PageHeading } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth/session";
import { formatRomanianDateTime } from "@/lib/formatting/dates";
import { listSources } from "@/lib/ingestion/queries";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Surse monitorizate" };

const MESSAGES: Record<string, string> = {
  adaugata: "Sursa a fost adăugată. Va fi verificată la următoarea sincronizare.",
  salvata: "Sursa a fost salvată.",
  stearsa: "Sursa a fost ștearsă.",
};

export default async function SourcesPage({ searchParams }: PageProps<"/admin/surse">) {
  await requireAdmin("admin");
  const [sources, sp] = await Promise.all([listSources(), searchParams]);
  const message = typeof sp.mesaj === "string" ? MESSAGES[sp.mesaj] : undefined;
  return (
    <AdminPage>
      <PageHeading
        title="Surse monitorizate"
        lead="Fluxuri RSS sau Atom ale publicațiilor. Din fiecare flux se rețin doar articolele care par să descrie uciderea unei femei."
        actions={
          <Link href="/admin/surse/noua" className={BUTTON.primary}>
            Adaugă o sursă
          </Link>
        }
      />
      <div className="mt-5 grid gap-4">
        {message && <FlashMessage message={message} />}
        {sources.length === 0 && (
          <Alert>
            Nicio sursă configurată. Platforma nu include fluxuri predefinite: adăugați doar fluxuri publice pe care le-ați verificat și ale căror termeni
            permit utilizarea.
          </Alert>
        )}
      </div>
      {sources.length > 0 && (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[56rem] border-collapse text-left text-[0.9375rem]">
            <caption className="sr-only">Surse monitorizate</caption>
            <thead>
              <tr className="border-b border-line-strong text-[0.8125rem] text-muted">
                <th scope="col" className="py-2 pr-4 font-medium">Publicația</th>
                <th scope="col" className="py-2 pr-4 font-medium">Stare</th>
                <th scope="col" className="py-2 pr-4 font-medium">Ultima verificare reușită</th>
                <th scope="col" className="py-2 pr-4 font-medium">Următoarea verificare</th>
                <th scope="col" className="py-2 text-right font-medium">Articole</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.id} className="border-b border-line align-top">
                  <td className="py-2.5 pr-4">
                    <Link href={`/admin/surse/${s.id}`} className="text-ink underline-offset-4 hover:underline">
                      {s.name}
                    </Link>
                    <span className="block text-[0.8125rem] break-all text-muted">{s.feedUrl}</span>
                  </td>
                  <td className="py-2.5 pr-4 text-[0.875rem]">
                    {!s.enabled ? (
                      <span className="text-muted">Inactivă</span>
                    ) : s.lastError ? (
                      <span className="text-burgundy">
                        Eroare{s.consecutiveFailures > 1 ? ` (${s.consecutiveFailures} la rând)` : ""}: {s.lastError}
                      </span>
                    ) : (
                      <span className="text-ink-2">Activă</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-4 text-[0.875rem] whitespace-nowrap text-ink-2">{s.lastSuccessAt ? formatRomanianDateTime(s.lastSuccessAt) : "—"}</td>
                  <td className="py-2.5 pr-4 text-[0.875rem] whitespace-nowrap text-ink-2">
                    {s.enabled ? (s.nextCheckAt ? formatRomanianDateTime(s.nextCheckAt) : "la următoarea sincronizare") : "—"}
                  </td>
                  <td className="tabular py-2.5 text-right text-ink-2">{s.candidates}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminPage>
  );
}
