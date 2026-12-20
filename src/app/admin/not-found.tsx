import { AdminPage, PageHeading, TextLink } from "@/components/admin/ui";

export default function AdminNotFound() {
  return (
    <AdminPage narrow>
      <PageHeading title="Pagina nu a fost găsită" lead="Cazul sau pagina căutată nu există (poate a fost ștearsă)." />
      <div className="mt-6">
        <TextLink href="/admin/cazuri">Înapoi la cazuri</TextLink>
      </div>
    </AdminPage>
  );
}
