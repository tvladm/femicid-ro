import { countMessages } from "@/lib/admin/messages";
import { getAdminSession } from "@/lib/auth/session";
import { AdminNavLinks, type AdminNavLink } from "./AdminNavLinks";
import { SignOutButton } from "./SignOutButton";

/** Navigation for signed-in administrators (nothing during the sign-in flow). */
export async function AdminNav() {
  const session = await getAdminSession();
  if (session.state !== "ok") return null;
  const { admin } = session;
  const messages = await countMessages();
  const links: AdminNavLink[] = [
    { href: "/admin", label: "Panou" },
    { href: "/admin/cazuri", label: "Cazuri" },
    { href: "/admin/candidati", label: "Articole" },
    { href: "/admin/mesaje", label: "Mesaje", unread: messages?.new },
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
    <>
      <div className="ml-auto flex min-h-11 items-center gap-5 text-[0.9375rem] text-ink-2">
        <span className="max-sm:hidden">
          {admin.displayName}, {admin.role === "admin" ? "administrator" : "editor"}
        </span>
        <SignOutButton />
      </div>
      <AdminNavLinks links={links} />
    </>
  );
}
