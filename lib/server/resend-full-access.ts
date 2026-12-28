import { Resend } from "resend";

// Resend's Full-access key (`RESEND_AUDIENCE_KEY`). The site's own key may only send; contacts, broadcasts and moving an
// email that waits at Resend need this one. It can manage the whole account, so only what needs it uses it.

let client: { key: string; resend: Resend } | null = null;

/** Null while the key isn't set. */
export function fullAccessResend(): Resend | null {
  const key = (process.env.RESEND_AUDIENCE_KEY ?? "").trim();
  if (!key) return null;
  if (client?.key !== key) client = { key, resend: new Resend(key) };
  return client.resend;
}
