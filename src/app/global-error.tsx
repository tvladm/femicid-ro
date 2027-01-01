"use client";

/**
 * The last resort, when even the layout of the site failed: a document of its
 * own, without the site's styles and fonts. It looks like the "în pregătire"
 * page (src/lib/config/site-mode.ts).
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="ro">
      <body style={{ margin: 0, background: "#fefcfd", color: "#341c26", font: '18px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif' }}>
        <title>Pagina nu s-a încărcat — Femicid România</title>
        <main style={{ maxWidth: "36rem", margin: "0 auto", padding: "18vh 1.5rem 3rem" }}>
          <h1 style={{ margin: "0 0 1.25rem", font: '400 2.5rem/1.15 Georgia, "Times New Roman", serif', letterSpacing: "-.02em" }}>
            Pagina nu <span style={{ whiteSpace: "nowrap" }}>s-a</span> încărcat
          </h1>
          <p style={{ margin: "0 0 2rem", color: "#66535c" }}>
            Este o problemă la noi. Încearcă din nou peste câteva momente. Dacă ești în pericol, sună la{" "}
            <a href="tel:112" style={{ color: "#b71957" }}>
              112
            </a>
            .
          </p>
          <button
            type="button"
            onClick={retry}
            style={{ padding: "0.75rem 1.5rem", border: 0, borderRadius: "999px", background: "#ffeff5", color: "#581b30", font: "inherit", cursor: "pointer" }}
          >
            Încearcă din nou
          </button>
        </main>
      </body>
    </html>
  );
}
