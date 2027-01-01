import type { Metadata } from "next";
import { Fragment } from "react";
import { MessageActions } from "@/components/admin/MessageActions";
import { AdminPage, Alert, FilterLinks, PageHeading, PageLinks } from "@/components/admin/ui";
import { MESSAGE_PAGE_SIZE, countMessages, listMessages } from "@/lib/admin/messages";
import { requireAdmin } from "@/lib/auth/session";
import { formatRomanianDateTime } from "@/lib/formatting/dates";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Mesaje" };

export default async function MessagesPage({ searchParams }: PageProps<"/admin/mesaje">) {
  await requireAdmin();
  const { statut, pagina } = await searchParams;
  const solved = statut === "rezolvate";
  const counts = await countMessages();
  const pages = Math.max(1, Math.ceil((counts?.[solved ? "solved" : "new"] ?? 0) / MESSAGE_PAGE_SIZE));
  const page = Math.max(1, Math.min(pages, Math.trunc(Number(pagina)) || 1));
  const messages = counts ? await listMessages(solved, page) : [];
  const href = solved ? "/admin/mesaje?statut=rezolvate" : "/admin/mesaje";

  return (
    <AdminPage narrow>
      <PageHeading title="Mesaje" lead="Ce scriu vizitatorii pe pagina de contact. Mesajele se șterg singure după 12 luni." />
      {counts ? (
        <>
          <div className="mt-8">
            <FilterLinks
              label="Statut"
              items={[
                { key: "new", label: "Noi", href: "/admin/mesaje", count: counts.new, current: !solved },
                { key: "solved", label: "Rezolvate", href: "/admin/mesaje?statut=rezolvate", count: counts.solved, current: solved },
              ]}
            />
          </div>
          {messages.length === 0 ? (
            <p className="mt-6 text-[1rem] text-muted">{solved ? "Niciun mesaj rezolvat." : "Niciun mesaj nou."}</p>
          ) : (
            <ul className="mt-6 divide-y divide-line border-y border-line">
              {messages.map((m) => (
                <li key={m.id} className="py-6">
                  <p className="text-[0.9375rem] [overflow-wrap:anywhere] text-muted">
                    <time dateTime={m.createdAt.toISOString()}>{formatRomanianDateTime(m.createdAt)}</time>
                    <span aria-hidden className="mx-2 text-line-strong">
                      ·
                    </span>
                    {m.email ?? "fără adresă de e-mail"}
                  </p>
                  <p className="mt-2 text-[1.0625rem] leading-7 [overflow-wrap:anywhere] whitespace-pre-line text-ink">{withLinks(m.message)}</p>
                  <MessageActions id={m.id} email={m.email} solved={m.solvedAt !== null} />
                </li>
              ))}
            </ul>
          )}
          <PageLinks
            page={page}
            pages={pages}
            hrefFor={(p) => `${href}${solved ? "&" : "?"}pagina=${p}`}
            labels={["Mai noi", "Mai vechi"]}
          />
        </>
      ) : (
        <div className="mt-8">
          <Alert tone="info">
            Tabelul pentru mesaje nu există încă în baza de date, așa că formularul de contact nu poate trimite nimic (vezi docs/DATABASE.md).
          </Alert>
        </div>
      )}
    </AdminPage>
  );
}

/** The addresses in a message open in a new tab; the text shows exactly where each one leads. */
function withLinks(text: string) {
  return text.split(/(https?:\/\/[^\s<>"]+)/).map((part, i) =>
    i % 2 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
        {part}
      </a>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}
