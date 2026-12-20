import { getAdminSession } from "@/lib/auth/session";
import { AdminNavLinks } from "./AdminNavLinks";
import { SignOutButton } from "./SignOutButton";

/** Navigation for signed-in administrators (nothing during the sign-in flow). */
export async function AdminNav() {
  const session = await getAdminSession();
  if (session.state !== "ok") return null;
  const { admin } = session;
  const links = [
    { href: "/admin", label: "Panou" },
    { href: "/admin/cazuri", label: "Cazuri" },
    { href: "/admin/candidati", label: "Articole" },
    { href: "/admin/import", label: "Import" },
    { href: "/admin/sincronizare", label: "Sincronizare" },
    { href: "/admin/jurnal", label: "Jurnal" },
    ...(admin.role === "admin"
      ? [
          { href: "/admin/surse", label: "Surse" },
          { href: "/admin/cautare-istorica", label: "Căutare istorică" },
          { href: "/admin/administratori", label: "Administratori" },
          { href: "/admin/setari", label: "Setări" },
        ]
      : []),
  ];
  return (
    <div className="flex flex-1 flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <AdminNavLinks links={links} />
      <div className="flex items-center gap-4 text-[0.875rem] text-ink-2">
        <span>
          {admin.displayName}
          <span className="text-muted"> · {admin.role === "admin" ? "administrator" : "editor"}</span>
        </span>
        <SignOutButton className="text-[0.875rem] font-medium text-burgundy hover:underline" />
      </div>
    </div>
  );
}
