"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { addArticleAction, articleCommandAction, updateArticleAction, type ActionState } from "@/app/admin/actions";
import type { AdminArticle } from "@/lib/admin/cases";
import { formatRomanianDate } from "@/lib/formatting/dates";
import { headlineOf } from "@/lib/formatting/headline";
import { Alert, Button, BUTTON, OpenMark, TextField } from "./ui";

function ArticleFields({ state, initial, idPrefix }: { state: ActionState; initial?: AdminArticle; idPrefix: string }) {
  const v = (name: string, fallback = "") => {
    const value = state.values?.[name];
    return typeof value === "string" ? value : fallback;
  };
  const err = (name: string) => state.fieldErrors?.[name];
  return (
    <>
      <TextField id={`${idPrefix}-url`} name="url" label="Adresa articolului" type="url" inputMode="url" defaultValue={v("url", initial?.url)} error={err("url")} required />
      <TextField id={`${idPrefix}-title`} name="title" label="Titlul original" defaultValue={v("title", initial?.title)} error={err("title")} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField id={`${idPrefix}-publication`} name="publicationName" label="Publicația" defaultValue={v("publicationName", initial?.publicationName)} error={err("publicationName")} required />
        <TextField id={`${idPrefix}-date`} name="publishedOn" label="Data publicării" type="date" defaultValue={v("publishedOn", initial?.publishedOn)} error={err("publishedOn")} required />
      </div>
    </>
  );
}

function StateAlert({ state }: { state: ActionState }) {
  if (state.error) {
    return (
      <Alert tone="error">
        {state.error}
        {state.conflictCaseId && (
          <>
            {" "}
            <Link href={`/admin/cazuri/${state.conflictCaseId}`} className="font-medium underline">
              Deschide cazul existent
            </Link>
          </>
        )}
      </Alert>
    );
  }
  if (state.message) return <Alert tone="success">{state.message}</Alert>;
  return null;
}

function ArticleRow({ caseId, article, editable }: { caseId: string; article: AdminArticle; editable: boolean }) {
  const [editing, setEditing] = useState(false);
  const [editState, edit, saving] = useActionState(updateArticleAction, {});
  const [cmdState, command, running] = useActionState(articleCommandAction, {});
  return (
    <li className="grid gap-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-[18rem]">
          <p className="text-[0.875rem] text-muted">
            {article.publicationName} · <time dateTime={article.publishedOn}>{formatRomanianDate(article.publishedOn)}</time>
            {article.isPrimary && <span className="ml-2 font-medium text-accent">Sursă principală</span>}
          </p>
          <a href={article.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-0.5 block text-[0.9375rem] text-ink underline-offset-4 hover:underline">
            {headlineOf(article)}
          </a>
          <p className="mt-0.5 truncate text-[0.875rem] text-muted">{article.url}</p>
        </div>
        {editable && (
          <form action={command} className="flex flex-wrap gap-2">
            <input type="hidden" name="id" value={caseId} />
            <input type="hidden" name="articleId" value={article.id} />
            <button type="button" className={BUTTON.secondary} onClick={() => setEditing((e) => !e)} aria-expanded={editing}>
              {editing ? "Închide" : "Modifică"}
            </button>
            {!article.isPrimary && (
              <button type="submit" name="command" value="primary" className={BUTTON.secondary} disabled={running}>
                Fă principală
              </button>
            )}
            <button type="submit" name="command" value="remove" className={BUTTON.danger} disabled={running}>
              Elimină
            </button>
          </form>
        )}
      </div>
      <StateAlert state={cmdState} />
      {editing && (
        <form action={edit} className="grid gap-4 rounded-lg bg-wash p-5 sm:p-6" noValidate>
          <input type="hidden" name="id" value={caseId} />
          <input type="hidden" name="articleId" value={article.id} />
          <StateAlert state={editState} />
          <ArticleFields state={editState} initial={article} idPrefix={`edit-${article.id}`} />
          <div>
            <Button type="submit" disabled={saving}>
              {saving ? "Se salvează…" : "Salvează sursa"}
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}

export function SourcesPanel({ caseId, articles, editable }: { caseId: string; articles: AdminArticle[]; editable: boolean }) {
  const [state, add, adding] = useActionState(addArticleAction, {});
  return (
    <div>
      {articles.length === 0 ? (
        <p className="py-4 text-[0.9375rem] text-muted">Cazul nu are încă surse.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {articles.map((a) => (
            <ArticleRow key={a.id} caseId={caseId} article={a} editable={editable} />
          ))}
        </ul>
      )}
      {editable && (
        <details className="group mt-6 rounded-lg border border-line bg-surface">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-lg px-6 py-4 text-[1rem] text-accent [&::-webkit-details-marker]:hidden">
            Adaugă o sursă
            <OpenMark />
          </summary>
          <form action={add} className="grid gap-5 border-t border-line p-6" noValidate>
            <input type="hidden" name="id" value={caseId} />
            <p className="text-[0.9375rem] text-muted">
              Adăugați aici alte articole despre același incident. Mai multe articole nu înseamnă mai multe cazuri.
            </p>
            <StateAlert state={state} />
            <ArticleFields state={state} idPrefix="new-article" />
            <label className="flex items-center gap-2 text-[0.9375rem] text-ink">
              <input type="checkbox" name="makePrimary" className="size-4 accent-accent" /> Folosește ca sursă principală
            </label>
            <div>
              <Button type="submit" disabled={adding}>
                {adding ? "Se adaugă…" : "Adaugă sursa"}
              </Button>
            </div>
          </form>
        </details>
      )}
    </div>
  );
}
