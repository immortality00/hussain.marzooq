import type { EmailContent } from "@/lib/server/email";
import { frame, headline, paragraph, pill, plainLink, quote, SIGN_OFF } from "@/lib/server/email-frame";
import { adminInquiryHref, adminReviewHref } from "@/lib/admin-links";
import { netlifyFunctionHref } from "@/lib/netlify-pages";
import { signInBlocked } from "@/lib/sign-in-alert";
import type { WatchLink, WatchMessage } from "@/lib/watch-message";
import { sourceLine, type InquirySource } from "@/lib/visit-source";

// The admin alerts, in the same layout as the visitor emails. iCloud sent the old bare alert to Junk every time
// (score 4.33) while the same alert in this layout, from the same address to the same inbox, reached the Inbox (U1).

const PREVIEW_MAX = 150;

type Alert = { subject: string; heading: string; lines: string[]; quoted?: string; links?: WatchLink[]; action: { href: string; label: string } };

function alertEmail({ subject, heading, lines, quoted, links = [], action }: Alert): EmailContent {
  const body = [
    headline(heading, 30),
    ...lines.map(paragraph),
    ...links.map((link) => plainLink(link.lead, link.href)),
    quoted ? quote(quoted) : "",
    pill(action.href, action.label),
  ].filter(Boolean);
  const preheader = (quoted ?? lines.join(" · ")).replace(/\s+/g, " ").trim().slice(0, PREVIEW_MAX);
  return {
    subject,
    html: frame({ title: subject, preheader, body: body.join("\n"), footer: SIGN_OFF }),
    text: [heading, ...lines, ...links.map((link) => `${link.lead} ${link.href}`), quoted ?? "", `${action.label}: ${action.href}`, `—\n${SIGN_OFF}`]
      .filter(Boolean)
      .join("\n\n"),
  };
}

export function inquiryAlert(
  data: {
    id: string;
    name: string;
    email: string;
    message: string;
    serviceName: string | null;
    category: string | null;
    source?: InquirySource | null;
  },
  baseUrl: string
): EmailContent {
  const about = [data.serviceName && `Service: ${data.serviceName}`, data.category && `Category: ${data.category}`];
  return alertEmail({
    subject: `New inquiry from ${data.name}`,
    heading: `New inquiry from ${data.name}`,
    lines: [`${data.name} · ${data.email}`, about.filter(Boolean).join(" · "), sourceLine(data.source ?? null)].filter(Boolean),
    quoted: data.message,
    action: { href: `${baseUrl}${adminInquiryHref(data.id)}`, label: "Open the inquiry" },
  });
}

export function reviewAlert(
  data: { id: string; name: string; email: string; review: string; rating: number | null; about: string | null },
  baseUrl: string
): EmailContent {
  const stars = data.rating ? "★".repeat(data.rating) + "☆".repeat(5 - data.rating) : "No rating";
  return alertEmail({
    subject: `New review from ${data.name}`,
    heading: `New review from ${data.name}`,
    lines: [`${data.name} · ${data.email}`, data.about ? `About: ${data.about}` : "", stars, "It shows on your site once you approve it."].filter(Boolean),
    quoted: data.review,
    action: { href: `${baseUrl}${adminReviewHref(data.id)}`, label: "Read and approve" },
  });
}

export function removalAlert(
  data: { personName: string; slug: string; email: string; reason: string },
  baseUrl: string
): EmailContent {
  const label = data.personName || data.slug;
  return alertEmail({
    subject: `Removal request for ${label}`,
    heading: `Removal request for ${label}`,
    lines: [`Asked by ${data.email}. Nothing changes until you answer it.`],
    links: [{ lead: `Profile: ${label}`, href: `${baseUrl}/people/${encodeURIComponent(data.slug)}` }],
    quoted: data.reason,
    action: { href: `${baseUrl}/admin/removal-requests`, label: "Answer the request" },
  });
}

export function signInRefusedAlert(data: { device: string; reason: "rejected" | "wrong-number"; url: string }, baseUrl: string): EmailContent {
  const { title, body } = signInBlocked(data.device, data.reason);
  return alertEmail({
    subject: `${title}: ${data.device}`,
    heading: title,
    lines: [body],
    action: { href: `${baseUrl}${data.url}`, label: "Open in admin" },
  });
}

/** It waits at Resend and goes out only when the watch has been silent for an hour (lib/server/watch/stopped-email.ts). */
export function checksStoppedEmail(): EmailContent {
  return alertEmail({
    subject: "Your site's checks have stopped",
    heading: "Your site's checks have stopped",
    lines: [
      "They haven't run for about an hour. Until they work again, nothing tells you about sales, offers, votes on your contracts, or problems with your site.",
      "First open hussain.art. If it doesn't open, your site is down, and Netlify says why. If it opens, the page below shows what stopped the checks.",
      "You get a message when they work again.",
    ],
    action: { href: netlifyFunctionHref("watch"), label: "Open the checks in Netlify" },
  });
}

export function watchAlert(message: WatchMessage, baseUrl: string): EmailContent {
  return alertEmail({
    subject: message.title,
    heading: message.title,
    lines: message.lines,
    links: message.links,
    action: { href: `${baseUrl}${message.url}`, label: "Open in admin" },
  });
}
