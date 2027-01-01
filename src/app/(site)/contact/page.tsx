import { Container } from "@/components/ui/Container";
import { SiteLink } from "@/components/ui/SiteLink";
import { pageMetadata } from "@/lib/config/page-metadata";
import { getContactEmail, usesDatabase } from "@/lib/config/site";
import { ContactForm } from "./ContactForm";

export const metadata = pageMetadata({
  title: "Contact",
  description: "Scrie-ne dacă ai găsit o greșeală, dacă lipsește un caz sau dacă ai o întrebare despre Femicid România.",
  canonical: "/contact",
});

export default function ContactPage() {
  const email = getContactEmail();
  return (
    <main>
      <Container className="grid gap-x-16 gap-y-9 pt-7 pb-6 md:pt-14 md:pb-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,33rem)]">
        <div>
          <p className="eyebrow">Contact</p>
          <h1 className="title-page mt-2.5">Scrie-ne</h1>
          <div className="prose-editorial mt-4 max-w-[30rem] space-y-4 md:mt-6">
            <p>Ai găsit o greșeală, lipsește un caz sau ai o întrebare? Dacă scrii despre un caz, adaugă linkul către un articol.</p>
            {email && (
              <p>
                Poți scrie și la <a href={`mailto:${email}`}>{email}</a>.
              </p>
            )}
            <p>
              Aici nu răspundem la urgențe. Dacă ești în pericol, sună la 112 sau vezi <SiteLink href="/ajutor">pagina de ajutor</SiteLink>.
            </p>
          </div>
        </div>
        <ContactForm enabled={usesDatabase()} />
      </Container>
    </main>
  );
}
