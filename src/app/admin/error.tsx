"use client";

import { AdminPage, BUTTON, PageHeading } from "@/components/admin/ui";

/** In place of an administration page that could not be made. The details are in the server log only. */
export default function AdminError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <AdminPage narrow>
      <PageHeading title="Pagina nu s-a încărcat" lead="A apărut o eroare neașteptată. Datele deja salvate nu sunt afectate." />
      <div className="mt-6">
        <button type="button" onClick={retry} className={BUTTON.secondary}>
          Încearcă din nou
        </button>
      </div>
    </AdminPage>
  );
}
