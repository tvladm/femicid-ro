"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { FILLED_PILL, QUIET_PILL } from "@/components/ui/Pill";
import { SiteLink } from "@/components/ui/SiteLink";
import { EMAIL_MAX_LENGTH, MESSAGE_MAX_LENGTH, TRAP_FIELD } from "@/lib/contact/validation";
import { sendMessage, type SendResult } from "./actions";

interface FormState extends SendResult {
  /** What was typed: React empties the form after every attempt. */
  email?: string;
  message?: string;
}

const CONTROL =
  "mt-2 block w-full border border-line-strong bg-surface px-5 text-[1rem] text-ink transition-colors duration-150 hover:border-accent/60 disabled:bg-wash aria-invalid:border-accent";

/** The form on /contact. `enabled` is false where nothing can be sent: in the demonstration without a database. */
export function ContactForm({ enabled }: { enabled: boolean }) {
  const [round, setRound] = useState(0);
  return <MessageForm key={round} enabled={enabled} again={round > 0} onAgain={() => setRound(round + 1)} />;
}

function MessageForm({ enabled, again, onAgain }: { enabled: boolean; again: boolean; onAgain: () => void }) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const sentTitle = useRef<HTMLHeadingElement>(null);
  const [state, send, pending] = useActionState<FormState, FormData>(async (_previous, data) => {
    // No connection, or a page opened before the site was last changed: what was typed must not be lost.
    const result = await sendMessage(data).catch(() => ({ error: "Mesajul nu a putut fi trimis. Copiază textul, reîncarcă pagina și încearcă din nou." }));
    return { ...result, email: String(data.get("email") ?? ""), message: String(data.get("message") ?? "") };
  }, {});
  const { fieldErrors = {} } = state;

  // The focus goes where the answer is, so that a screen reader says it.
  useEffect(() => {
    if (state.sent) sentTitle.current?.focus();
    else form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [state]);

  if (state.sent) {
    return (
      <div className="self-start rounded-box bg-wash px-6 py-8 md:px-10 md:py-10">
        <h2 ref={sentTitle} tabIndex={-1} className="title-section outline-none">
          Mesajul a fost trimis
        </h2>
        <p className="mt-3 text-[1.0625rem] leading-7 [overflow-wrap:anywhere] text-ink-2">
          Îți mulțumim. {state.email && <>Dacă este nevoie de un răspuns, îl trimitem la {state.email}.</>}
        </p>
        <button type="button" onClick={onAgain} className={`${QUIET_PILL} mt-7 bg-tint-strong`}>
          Scrie alt mesaj
        </button>
      </div>
    );
  }

  return (
    <form ref={form} action={send} noValidate>
      <fieldset disabled={!enabled} className="grid gap-6">
        {!enabled && <p className="text-[1rem] leading-6 text-ink-2">Versiune demonstrativă: mesajele nu se trimit.</p>}
        <div>
          <label htmlFor={`${id}-mesaj`} className="text-[1.0625rem] font-medium text-ink">
            Mesajul tău
          </label>
          <textarea
            id={`${id}-mesaj`}
            name="message"
            required
            rows={7}
            maxLength={MESSAGE_MAX_LENGTH}
            defaultValue={state.message}
            autoFocus={again}
            aria-invalid={fieldErrors.message ? true : undefined}
            aria-describedby={fieldErrors.message ? `${id}-mesaj-eroare` : undefined}
            className={`${CONTROL} min-h-44 resize-y rounded-[1.5rem] py-3.5 leading-7 focus-visible:rounded-[1.5rem]`}
          />
          {fieldErrors.message && (
            <p id={`${id}-mesaj-eroare`} className="mt-2 text-[0.9375rem] text-accent">
              {fieldErrors.message}
            </p>
          )}
        </div>
        <div>
          <label htmlFor={`${id}-email`} className="text-[1.0625rem] font-medium text-ink">
            Adresa ta de e-mail <span className="font-normal text-muted">(opțional)</span>
          </label>
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="email"
            maxLength={EMAIL_MAX_LENGTH}
            defaultValue={state.email}
            aria-invalid={fieldErrors.email ? true : undefined}
            aria-describedby={`${id}-email-nota`}
            className={`${CONTROL} h-[3.125rem] rounded-full focus-visible:rounded-full`}
          />
          <p id={`${id}-email-nota`} className={`mt-2 text-[0.9375rem] ${fieldErrors.email ? "text-accent" : "text-muted"}`}>
            {fieldErrors.email ?? "Doar dacă vrei un răspuns."}
          </p>
        </div>
        {/* People never see this field; programs that fill in everything do. */}
        <div aria-hidden className="sr-only">
          <label htmlFor={`${id}-capcana`}>Lasă gol</label>
          <input id={`${id}-capcana`} name={TRAP_FIELD} tabIndex={-1} autoComplete="off" />
        </div>
        {state.error && (
          <p role="alert" className="text-[1rem] leading-6 text-accent">
            {state.error}
          </p>
        )}
        <div className="grid justify-items-start gap-5">
          <button type="submit" disabled={pending} className={`${FILLED_PILL} h-[3.125rem] px-7 text-[1.0625rem] disabled:opacity-60`}>
            {pending ? "Se trimite…" : "Trimite mesajul"}
          </button>
          <p className="text-[0.9375rem] leading-6 text-muted">
            Te rugăm să nu scrii detalii din viața privată a altor persoane. Mesajul este șters după cel mult 12 luni. Vezi{" "}
            <SiteLink href="/confidentialitate#mesaje" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
              ce păstrăm
            </SiteLink>
            .
          </p>
          <noscript>Formularul are nevoie de JavaScript.</noscript>
        </div>
      </fieldset>
    </form>
  );
}
