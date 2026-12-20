import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { Wordmark } from "@/components/layout/Wordmark";
import { getSupabaseConfig } from "@/lib/auth/config";
import { isDemoMode, usesDatabase } from "@/lib/config/site";

// Admin pages depend on the session and always render per request; instant
// (prefetched) navigation validation does not apply here.
export const instant = false;

export const metadata: Metadata = {
  title: { default: "Administrare", template: "%s — Administrare femicid.ro" },
  robots: { index: false, follow: false, nocache: true },
};

/**
 * Administration area. Every page below authorizes on the server
 * (requireAdmin); this layout only provides the chrome. Session-dependent UI
 * streams behind Suspense (Cache Components: cookies are request data).
 */
export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const available = usesDatabase() && getSupabaseConfig() !== null;
  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex min-h-14 w-full max-w-[90rem] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-2 sm:px-8">
          <div className="flex items-baseline gap-3">
            <Wordmark className="text-[1.25rem]" />
            <span className="text-[0.8125rem] font-medium tracking-[0.06em] text-muted uppercase">Administrare</span>
            {isDemoMode() && (
              <span className="rounded-xs bg-burgundy-soft px-2 py-0.5 text-[0.75rem] font-medium text-burgundy-dark">Date demonstrative</span>
            )}
          </div>
          {available && (
            <Suspense fallback={null}>
              <AdminNav />
            </Suspense>
          )}
        </div>
      </header>
      <div id="continut" className="flex-1">
        {available ? (
          <Suspense fallback={<p className="px-8 py-10 text-[0.9375rem] text-muted">Se încarcă…</p>}>{children}</Suspense>
        ) : (
          <AdminUnavailable />
        )}
      </div>
    </>
  );
}

function AdminUnavailable() {
  return (
    <main className="mx-auto w-full max-w-[40rem] px-5 pt-16 pb-20">
      <h1 className="font-serif text-[2rem] leading-[1.15] font-normal text-ink">Administrarea nu este disponibilă</h1>
      <p className="mt-4 text-[1rem] leading-relaxed text-ink-2">
        Această versiune a platformei afișează setul de date demonstrativ inclus în cod și nu este conectată la o bază de date. Administrarea
        cazurilor necesită o bază de date PostgreSQL și Supabase Auth (vezi docs/DATABASE.md).
      </p>
    </main>
  );
}
