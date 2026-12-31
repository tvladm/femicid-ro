/** Slim, always-visible notice shown whenever the fictional dataset is served. */
export function DemoNotice() {
  return (
    <div role="note" className="bg-tint px-6 py-1.5 text-center text-[0.8125rem] leading-snug text-wine">
      <strong className="font-semibold">Versiune demonstrativă.</strong> Datele afișate sunt fictive.
    </div>
  );
}
