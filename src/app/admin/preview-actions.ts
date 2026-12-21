"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { createPreviewToken, PREVIEW_COOKIE, PREVIEW_HOURS, previewSecret } from "@/lib/config/preview";
import { getSiteMode } from "@/lib/config/site-mode";

/** Opens the private public site for this administrator's browser (8 hours). */
export async function startSitePreview(): Promise<void> {
  await requireAdmin();
  const secret = previewSecret();
  if (getSiteMode() !== "private" || !secret) redirect("/admin");
  (await cookies()).set(PREVIEW_COOKIE, await createPreviewToken(secret), {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: PREVIEW_HOURS * 3600,
  });
  redirect("/");
}

export async function stopSitePreview(): Promise<void> {
  await requireAdmin();
  (await cookies()).delete({ name: PREVIEW_COOKIE, path: "/" });
  redirect("/admin");
}
