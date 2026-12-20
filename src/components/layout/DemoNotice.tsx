/** Slim, always-visible notice shown whenever the fictional dataset is served. */
export function DemoNotice() {
  return (
    <div className="border-b border-burgundy/10 bg-burgundy-soft text-burgundy-dark" role="note">
      <p className="mx-auto max-w-[1360px] px-5 py-1.5 text-center text-[0.8125rem] leading-snug sm:px-8 lg:px-10">
        <span className="font-medium">Versiune demonstrativă.</span> Datele afișate sunt fictive.
      </p>
    </div>
  );
}
