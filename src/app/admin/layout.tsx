import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { ADMIN_WIDTH } from "@/components/admin/ui";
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
    <div className="page-glow flex flex-1 flex-col">
      <header>
        <div className={`mx-auto flex flex-wrap items-center gap-x-6 pt-6 ${ADMIN_WIDTH}`}>
          <div className="flex min-h-11 min-w-0 flex-1 flex-wrap items-baseline gap-x-4 pt-1.5">
            <Wordmark className="text-[1.625rem]" />
            <span className="text-[1rem] text-ink-2">Administrare</span>
            {isDemoMode() && <span className="rounded-full bg-tint-strong px-3 py-0.5 text-[0.875rem] whitespace-nowrap text-wine">Date demonstrative</span>}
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
          <Suspense fallback={<p className={`mx-auto py-10 text-[1rem] text-muted ${ADMIN_WIDTH}`}>Se încarcă…</p>}>{children}</Suspense>
        ) : (
          <AdminUnavailable />
        )}
      </div>
    </div>
  );
}

function AdminUnavailable() {
  return (
    <main className="mx-auto w-full max-w-[40rem] px-5 pt-16 pb-20">
      <h1 className="font-display text-[2.5rem] leading-[1.15] tracking-[-0.03em] text-ink">Administrarea nu este disponibilă</h1>
      <p className="mt-5 text-[1.0625rem] leading-relaxed text-ink-2">
        Această versiune a platformei afișează setul de date demonstrativ inclus în cod și nu este conectată la o bază de date. Administrarea
        cazurilor necesită o bază de date PostgreSQL și Supabase Auth (vezi docs/DATABASE.md).
      </p>
    </main>
  );
}
