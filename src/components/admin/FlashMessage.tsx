"use client";

import { useEffect } from "react";
import { Alert } from "./ui";

/**
 * One-time confirmation passed in the URL (?mesaj=…) after a redirect. The
 * parameter is removed once shown, so the notice does not linger after later
 * actions or reloads.
 */
export function FlashMessage({ message }: { message: string }) {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("mesaj")) {
      url.searchParams.delete("mesaj");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
  }, []);
  return <Alert tone="success">{message}</Alert>;
}
