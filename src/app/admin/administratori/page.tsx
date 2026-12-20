import type { Metadata } from "next";
import { AdministratorActions } from "@/components/admin/AdministratorRow";
import { AdminPage, PageHeading, Section } from "@/components/admin/ui";
import { listAdministrators } from "@/lib/admin/settings";
import { requireAdmin } from "@/lib/auth/session";
import { formatRomanianDateTime } from "@/lib/formatting/dates";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Administratori" };

export default async function AdministratorsPage() {
  const admin = await requireAdmin("admin");
  const accounts = await listAdministrators();
  return (
    <AdminPage narrow>
      <PageHeading
        title="Administratori"
        lead="Editorii gestionează cazurile și sursele. Administratorii pot, în plus, gestiona conturile și setările setului de date."
      />
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {accounts.map((a) => (
          <li key={a.userId} className="flex flex-wrap items-start justify-between gap-4 py-4">
            <div className="min-w-0">
              <p className="text-[0.9375rem] font-medium text-ink">
                {a.displayName}
                {a.userId === admin.userId && <span className="ml-2 text-[0.8125rem] font-normal text-muted">(dumneavoastră)</span>}
              </p>
              <p className="text-[0.875rem] text-ink-2">{a.email}</p>
              <p className="mt-0.5 text-[0.8125rem] text-muted">
                {a.role === "admin" ? "Administrator" : "Editor"} · {a.active ? "activ" : "dezactivat"} · adăugat {formatRomanianDateTime(a.createdAt)}
              </p>
            </div>
            {a.userId !== admin.userId && <AdministratorActions userId={a.userId} role={a.role} active={a.active} />}
          </li>
        ))}
      </ul>
      <Section title="Invitarea unui cont nou">
        <p className="max-w-[44rem] text-[0.9375rem] leading-relaxed text-ink-2">
          Conturile noi se creează prin invitație, din linia de comandă, de către persoana care administrează infrastructura (cheia secretă
          Supabase nu este disponibilă aplicației web):
        </p>
        <pre className="mt-3 overflow-x-auto rounded-sm bg-wash px-4 py-3 text-[0.8125rem] text-ink">
          npm run admin -- invite --email adresa@exemplu.ro --name &quot;Nume&quot; --role editor
        </pre>
        <p className="mt-3 max-w-[44rem] text-[0.875rem] text-muted">
          Persoana invitată primește un e-mail, își alege parola și configurează autentificarea în doi pași la prima conectare.
        </p>
      </Section>
    </AdminPage>
  );
}
