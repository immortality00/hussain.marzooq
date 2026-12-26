import type { Db, Document } from "mongodb";
import {
  adminBlogPostHref,
  adminInquiryHref,
  adminNftHref,
  adminPageHref,
  adminRemovalHref,
  adminReviewHref,
} from "@/lib/admin-links";
import { homeImageGaps } from "@/app/admin/(protected)/pages/lib/rows";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { pageSectionsOf, type HomeSections } from "@/lib/server/page-sections";
import { readWatchStatus } from "@/lib/server/watch/state";
import { countOf } from "@/lib/plural";
import { cut, dubaiTime } from "@/lib/watch-message";
import { inquirySourceOf, sourceLine, type InquirySource } from "@/lib/visit-source";
import { keepOfferAlerts, storedOffersOn } from "./offers";
import { alertRecords, clearAlert, raiseAlert, type AlertInput } from "./records";

// Everything on the site that waits for Hussain is an alert, like the watch's: a new inquiry, review or removal request,
// a blog draft made from new media, a mint left unfinished, a homepage missing an image. Each is kept when it happens
// (the route that saves it); `ensureAttentionAlerts` keeps any that is missing one — those from before alerts existed,
// or one whose save was cut short — from the admin's data check.

const MESSAGE_MAX = 600;
const ITEMS_MAX = 200;
/** A mint not finished this long after its last step has stopped (the window closed, the wallet timed out). */
const MINT_STUCK_MS = 15 * 60_000;

const stars = (rating: unknown) =>
  typeof rating === "number" && rating >= 1 && rating <= 5 ? `${"★".repeat(rating)}${"☆".repeat(5 - rating)}` : null;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export function inquiryAlertInput(item: {
  id: string;
  name: string;
  message: string;
  serviceName?: string | null;
  category?: string | null;
  source?: InquirySource | null;
}): AlertInput {
  const topic = text(item.serviceName) || text(item.category);
  const from = sourceLine(item.source ?? null);
  const message = cut(item.message, MESSAGE_MAX);
  return {
    key: `inquiry:${item.id}`,
    severity: "warning",
    source: "inquiries",
    title: `New inquiry from ${text(item.name) || "someone without a name"}`,
    body: cut(topic ? `${topic} · ${item.message}` : item.message),
    lines: [...(topic ? [topic] : []), ...(from ? [from] : []), message],
    links: [{ label: "Open the inquiry", href: adminInquiryHref(item.id) }],
  };
}

export function reviewAlertInput(item: { id: string; name: string; review: string; rating?: unknown }): AlertInput {
  const rated = stars(item.rating);
  return {
    key: `review:${item.id}`,
    severity: "warning",
    source: "reviews",
    title: `New review from ${text(item.name) || "someone without a name"}`,
    body: cut(rated ? `${rated} · ${item.review}` : item.review),
    lines: [...(rated ? [rated] : []), cut(item.review, MESSAGE_MAX)],
    links: [{ label: "Open the review", href: adminReviewHref(item.id) }],
  };
}

export function removalAlertInput(item: { requestId: string; personId: string; personName: string; reason: string }): AlertInput {
  return {
    key: `removal:${item.requestId}`,
    severity: "warning",
    source: "privacy",
    title: `Removal request for ${text(item.personName) || "a profile"}`,
    body: cut(item.reason),
    lines: [cut(item.reason, MESSAGE_MAX)],
    links: [{ label: "Open the request", href: adminRemovalHref(item.personId) }],
  };
}

const DRAFT_WAITS = "The site wrote it from the work you added. Read it, then publish or dismiss it.";

export function draftAlertInput(post: { id: string; title: string }): AlertInput {
  const title = text(post.title) || "Untitled";
  return {
    key: `draft:${post.id}`,
    severity: "news",
    source: "blog",
    title: `Blog draft ready: “${title}”`,
    body: DRAFT_WAITS,
    lines: [DRAFT_WAITS],
    links: [{ label: "Open the draft", href: adminBlogPostHref(post.id) }],
  };
}

const MINT_WAITS = "It stopped before the artwork was saved. Finish it or discard it in Collections → Unfinished mints.";

export function mintAlertInput(draft: { id: string; title: string }): AlertInput {
  const title = text(draft.title) || "Untitled";
  return {
    key: `mint:${draft.id}`,
    severity: "warning",
    source: "minting",
    title: `The mint of “${title}” didn't finish`,
    body: MINT_WAITS,
    lines: [MINT_WAITS],
    links: [{ label: "Open unfinished mints", href: adminNftHref("unfinished") }],
  };
}

function pageImageAlertInput(gaps: string[]): AlertInput {
  return {
    key: "page-image:home",
    severity: "warning",
    source: "pages",
    title: `Home is missing ${countOf(gaps.length, "image")}`,
    body: `${gaps.join(", ")}. Visitors see an empty panel there.`,
    lines: [`${gaps.join(", ")}. Visitors see an empty panel there.`],
    links: [{ label: "Open Home", href: adminPageHref("home") }],
  };
}

/** Keeps an alert for something that happened once; never fails the save it follows. */
export async function keepAlert(db: Db, input: AlertInput, at: Date): Promise<void> {
  try {
    await raiseAlert(db, input, at, { once: true });
  } catch (error) {
    console.error(`[alerts] “${input.title}” not kept: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * The homepage's missing images: an alert while any is missing, back to normal (read — he put it right) once none is.
 * Archived while still missing, it isn't raised again until the page is whole and loses an image again.
 */
export async function syncPageImageAlert(db: Db, now: Date, by: string | null = null): Promise<void> {
  try {
    const home = pageSectionsOf("home", await db.collection("page_sections").findOne({ slug: "home" })).data as HomeSections;
    const gaps = homeImageGaps(home);
    const input = pageImageAlertInput(gaps);
    if (!gaps.length) {
      await clearAlert(db, input.key, now, { read: true, by });
      return;
    }
    const latest = await alertRecords(db).findOne({ key: input.key }, { sort: { createdAt: -1 } });
    if (latest && (latest.state !== "closed" || !latest.normalAt)) return;
    await raiseAlert(db, input, now);
  } catch (error) {
    console.error(`[alerts] the homepage's images not checked: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const WATCH_STOPPED = {
  contracts: {
    key: "watch:contracts",
    title: "Your contracts aren't being checked",
    line: (since: string) => `Not since ${since}. Until it works again, sales and votes don't reach you.`,
  },
  checks: {
    key: "watch:checks",
    title: "Your domains and wallets aren't being checked",
    line: (since: string) => `Not since ${since}. Until it works again, a problem with them doesn't reach you.`,
  },
} as const;

/**
 * A watch that stopped running can't say so: while a check hasn't run (lib/server/watch/state.ts), an alert says since
 * when — "watch:contracts" is the key the watch's own "TzKT hasn't answered" alert uses, so the two are one — and it
 * ends once the check runs again.
 */
export async function syncWatchStoppedAlerts(db: Db, now: Date): Promise<void> {
  try {
    const status = await readWatchStatus(db, now);
    const stoppedAt = {
      contracts: status.state === "attention" ? status.contractsStoppedAt : null,
      checks: status.state === "attention" ? status.checksStoppedAt : null,
    };
    for (const which of ["contracts", "checks"] as const) {
      const { key, title, line } = WATCH_STOPPED[which];
      const since = stoppedAt[which];
      if (!since) {
        await clearAlert(db, key, now);
        continue;
      }
      const open = await alertRecords(db).findOne({ openKey: key });
      if (open && !open.normalAt) continue;
      const text = line(dubaiTime(since));
      await raiseAlert(db, { key, severity: "warning", source: "watch", title, body: text, lines: [text], links: [] }, now);
    }
  } catch (error) {
    console.error(`[alerts] the watch's own checks not checked: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function keepMissing(db: Db, inputs: { input: AlertInput; at: Date }[]): Promise<number> {
  if (!inputs.length) return 0;
  const kept = new Set(
    (await alertRecords(db).find({ key: { $in: inputs.map(({ input }) => input.key) } }).project<{ key: string }>({ key: 1 }).toArray()).map(
      (doc) => doc.key
    )
  );
  let added = 0;
  for (const { input, at } of inputs) {
    if (kept.has(input.key)) continue;
    await keepAlert(db, input, at);
    added += 1;
  }
  return added;
}

const createdAt = (doc: Document, now: Date) => (doc.createdAt instanceof Date ? doc.createdAt : now);

/** Keeps an alert for everything still waiting that has none; each thing gets one alert, ever. */
export async function ensureAttentionAlerts(db: Db, now: Date = new Date()): Promise<number> {
  const recent = { sort: { createdAt: -1 as const }, limit: ITEMS_MAX };
  const [inquiries, reviews, removals, drafts, mints] = await Promise.all([
    db.collection("inquiries").find({ status: "new", isArchived: { $ne: true }, suspectedSpam: { $ne: true } }, recent).toArray(),
    db.collection("testimonials").find({ isApproved: { $ne: true }, suspectedSpam: { $ne: true } }, recent).toArray(),
    db.collection("removal_requests").find({ status: "pending" }, recent).toArray(),
    db.collection("blog_posts").find({ awaitingReview: true, isPublished: { $ne: true } }, recent).toArray(),
    db
      .collection("nft_drafts")
      .find(
        {
          network: TEZOS_CONTRACTS.network,
          state: { $in: ["built", "submitted", "registered"] },
          updatedAt: { $lte: new Date(now.getTime() - MINT_STUCK_MS) },
        },
        { limit: 50 }
      )
      .toArray(),
  ]);
  const added = await keepMissing(db, [
    ...inquiries.map((doc) => ({
      input: inquiryAlertInput({
        id: String(doc._id),
        name: text(doc.name),
        message: text(doc.message),
        serviceName: doc.serviceName,
        category: doc.category,
        source: inquirySourceOf(doc.source),
      }),
      at: createdAt(doc, now),
    })),
    ...reviews.map((doc) => ({
      input: reviewAlertInput({ id: String(doc._id), name: text(doc.name), review: text(doc.review), rating: doc.rating }),
      at: createdAt(doc, now),
    })),
    ...removals.map((doc) => ({
      input: removalAlertInput({ requestId: String(doc._id), personId: text(doc.personId), personName: text(doc.personName), reason: text(doc.reason) }),
      at: createdAt(doc, now),
    })),
    ...drafts.map((doc) => ({ input: draftAlertInput({ id: String(doc._id), title: text(doc.title) }), at: createdAt(doc, now) })),
    ...mints.map((doc) => ({ input: mintAlertInput({ id: String(doc._id), title: text(doc.title) }), at: now })),
  ]);
  await keepOfferAlerts(db, await storedOffersOn(db), now);
  await syncPageImageAlert(db, now);
  await syncWatchStoppedAlerts(db, now);
  return added;
}

let ensuredAt = 0;
const ENSURE_EVERY_MS = 5 * 60_000;

/** `ensureAttentionAlerts` at most every 5 minutes per server instance — the first admin data check after a start runs
 * it before answering, so a page's badges never show without their alerts. Never fails the check. */
export async function ensureAttentionAlertsIfDue(db: Db, now: Date = new Date()): Promise<void> {
  if (now.getTime() - ensuredAt < ENSURE_EVERY_MS) return;
  ensuredAt = now.getTime();
  try {
    await ensureAttentionAlerts(db, now);
  } catch (error) {
    console.error(`[alerts] waiting items not checked: ${error instanceof Error ? error.message : String(error)}`);
  }
}
