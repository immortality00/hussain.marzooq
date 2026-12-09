import { after } from "next/server";
import {
  sendInquiryNotification,
  sendRemovalRequestNotification,
  sendSignInRefusedNotification,
  sendTestimonialNotification,
  sendWatchNotification,
} from "@/lib/server/email";
import { sendAdminPush } from "@/lib/server/push";
import type { PushPayload } from "@/lib/push-subscription";
import type { WatchMessage } from "@/lib/watch-message";
import { ADMIN_APPROVE_SIGN_IN_PATH } from "@/lib/auth/admin-next-path";
import { adminInquiryHref, adminReviewHref } from "@/lib/admin-links";
import { sourceLine, type InquirySource } from "@/lib/visit-source";

export type AdminAlert =
  | {
      kind: "inquiry";
      // The saved inquiry: the alert opens it in admin.
      id: string;
      name: string;
      email: string;
      message: string;
      serviceName: string | null;
      category: string | null;
      // Where it came from (LEAD1), when known: a second line in the push and the email.
      source: InquirySource | null;
    }
  | {
      kind: "testimonial";
      // The saved review: the alert opens its window in admin.
      id: string;
      name: string;
      email: string;
      review: string;
      rating: number | null;
      about: string | null;
    }
  | {
      kind: "removal-request";
      personName: string;
      slug: string;
      email: string;
      reason: string;
    }
  | {
      kind: "sign-in-refused";
      device: string;
      reason: "rejected" | "wrong-number";
      // The alert kept for it on the Alerts screen, which the push and the email open.
      url: string;
    }
  | {
      // The scheduled watch (lib/server/watch): the contracts, the domains, the wallets' balances. `email` false
      // sends the push alone (routine alerts past the day's email budget).
      kind: "watch";
      message: WatchMessage;
      email: boolean;
    };

const SNIPPET_LENGTH = 120;

export function snippet(text: string, max: number = SNIPPET_LENGTH): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

export function adminAlertPush(alert: AdminAlert): PushPayload {
  switch (alert.kind) {
    case "inquiry": {
      const topic = alert.serviceName || alert.category;
      const main = topic ? `${topic} · ${snippet(alert.message)}` : snippet(alert.message);
      return {
        title: `New inquiry — ${alert.name}`,
        body: [main, sourceLine(alert.source)].filter(Boolean).join("\n"),
        url: adminInquiryHref(alert.id),
      };
    }
    case "testimonial": {
      const stars = alert.rating ? `${"★".repeat(alert.rating)}${"☆".repeat(5 - alert.rating)} · ` : "";
      return {
        title: `New review — ${alert.name}`,
        body: `${stars}${snippet(alert.review)}`,
        url: adminReviewHref(alert.id),
      };
    }
    case "removal-request":
      return {
        title: `Removal request — ${alert.personName || alert.slug}`,
        body: snippet(alert.reason),
        url: "/admin/removal-requests",
      };
    case "sign-in-refused":
      return {
        title: "Sign-in refused",
        body: `${alert.device} · ${alert.reason === "wrong-number" ? "wrong number picked" : "rejected"}`,
        url: alert.url,
      };
    case "watch":
      return { title: alert.message.title, body: alert.message.body, url: alert.message.url };
  }
}

function sendAlertEmail(alert: AdminAlert) {
  switch (alert.kind) {
    case "inquiry":
      return sendInquiryNotification(alert);
    case "testimonial":
      return sendTestimonialNotification(alert);
    case "removal-request":
      return sendRemovalRequestNotification(alert);
    case "sign-in-refused":
      return sendSignInRefusedNotification(alert);
    case "watch":
      return sendWatchNotification(alert.message, alert.email);
  }
}

/** What reached Hussain: an email (false when alert emails are off), and how many devices the push reached. */
export type AlertOutcome = { emailed: boolean; emailFailed: boolean; pushed: number; pushFailed: boolean };

export async function deliverAdminAlert(alert: AdminAlert): Promise<AlertOutcome> {
  const [email, push] = await Promise.allSettled([
    sendAlertEmail(alert),
    sendAdminPush(adminAlertPush(alert)),
  ]);

  if (email.status === "rejected") {
    console.error(`[admin-alert] ${alert.kind} email failed`, email.reason);
  }
  if (push.status === "rejected") {
    console.error(`[admin-alert] ${alert.kind} push failed`, push.reason);
  }
  return {
    emailed: email.status === "fulfilled" && email.value === true,
    emailFailed: email.status === "rejected",
    pushed: push.status === "fulfilled" ? push.value.sent : 0,
    pushFailed: push.status === "rejected" || push.value.failed > 0,
  };
}

export function queueAdminAlert(alert: AdminAlert) {
  try {
    after(() => deliverAdminAlert(alert));
  } catch {
    void deliverAdminAlert(alert);
  }
}

async function deliverApprovalRequest(device: string) {
  try {
    await sendAdminPush({ title: "Sign-in request", body: `${device} — approve?`, url: ADMIN_APPROVE_SIGN_IN_PATH });
  } catch (error) {
    console.error("[admin-alert] sign-in approval push failed", error);
  }
}

/** Asks every device with notifications on to approve a sign-in; push only, no email. */
export function queueApprovalRequest(device: string) {
  try {
    after(() => deliverApprovalRequest(device));
  } catch {
    void deliverApprovalRequest(device);
  }
}
