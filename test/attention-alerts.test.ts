import { beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { readAlertsAt, readAlertsByKey } from "@/lib/server/alerts/actions";
import {
  draftAlertInput,
  ensureAttentionAlerts,
  ensureAttentionAlertsIfDue,
  inquiryAlertInput,
  keepAlert,
  mintAlertInput,
  removalAlertInput,
  reviewAlertInput,
  syncPageImageAlert,
  syncWatchStoppedAlerts,
} from "@/lib/server/alerts/attention";
import { contractsStateId } from "@/lib/server/watch/state";
import { keepChecksStopped } from "@/lib/server/watch/alerting";
import { loadAdminAlerts } from "@/lib/server/alerts/read";
import { actOnAlert } from "@/lib/server/alerts/actions";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// Everything that waits for Hussain is an alert placed on the row or card it is about: kept when it happens, kept for
// anything still waiting that has none, read when he opens or acts on the thing, and archived only by him.

const db = memoryDb as unknown as Db;
const T0 = new Date("2026-12-04T10:00:00Z");
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);

type Doc = { _id: ObjectId; key: string; state: string; readAt?: Date | null; normalAt: Date | null; place?: { page: string; row: string } | null };
const docs = () => (memory.collections.admin_alerts ?? []) as unknown as Doc[];
const keys = () => docs().map((doc) => doc.key).sort();

const IMAGE = { url: "https://res.cloudinary.com/demo/image/upload/v1/a.jpg", publicId: "a" };
const NO_IMAGE = { url: "", publicId: "" };

function home(heroImages: (typeof IMAGE)[], cardImage = IMAGE) {
  return { slug: "home", data: { hero: { images: heroImages }, featuredCards: [{ title: "Work", image: cardImage }] } };
}

beforeEach(() => {
  resetMemoryDb();
  memory.unique.admin_alerts = ["openKey"];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("each waiting thing is one alert, placed on its row", () => {
  test("an inquiry, a review, a removal request, a draft and a mint carry their row and where they open", async () => {
    await keepAlert(db, inquiryAlertInput({ id: "i1", name: "Sara", message: "A shoot in May.", serviceName: "Portraits" }), T0);
    await keepAlert(db, reviewAlertInput({ id: "r1", name: "Ali", review: "Wonderful.", rating: 5 }), T0);
    await keepAlert(db, removalAlertInput({ requestId: "q1", personId: "p1", personName: "Lin", reason: "Please hide me." }), T0);
    await keepAlert(db, draftAlertInput({ id: "b1", title: "Gel light" }), T0);
    await keepAlert(db, mintAlertInput({ id: "d1", title: "Muse" }), T0);
    const { open } = await loadAdminAlerts(db);
    const byKey = Object.fromEntries(open.map((alert) => [alert.title, alert]));
    expect(byKey["New inquiry from Sara"]!.place).toMatchObject({ page: "/admin/inquiries", row: "i1", opens: true });
    expect(byKey["New review from Ali"]!.body).toBe("★★★★★ · Wonderful.");
    expect(byKey["New review from Ali"]!.place).toMatchObject({ page: "/admin/testimonials", row: "r1", opens: true });
    expect(byKey["Removal request for Lin"]!.place).toMatchObject({ page: "/admin/removal-requests", row: "p1", opens: false });
    expect(byKey["Blog draft ready: “Gel light”"]).toMatchObject({ severity: "news", place: { page: "/admin/blog", row: "b1" } });
    expect(byKey["The mint of “Muse” didn't finish"]!.place).toMatchObject({ page: "/admin/nft", row: "unfinished", opens: false });
  });

  test("kept once, ever: a retry or a second save adds nothing, and archiving it is final", async () => {
    const input = inquiryAlertInput({ id: "i1", name: "Sara", message: "Hi." });
    await keepAlert(db, input, T0);
    await keepAlert(db, input, minutes(5));
    expect(docs()).toHaveLength(1);
    await actOnAlert(db, docs()[0]!._id, { action: "archive", note: null, by: "Mac · Safari" }, minutes(6));
    await keepAlert(db, input, minutes(7));
    expect(docs()).toHaveLength(1);
  });

  test("a failed write never fails the save it follows", async () => {
    memory.failWritesTo.add("admin_alerts");
    await expect(keepAlert(db, inquiryAlertInput({ id: "i1", name: "Sara", message: "Hi." }), T0)).resolves.toBeUndefined();
  });
});

describe("waiting things with no alert get one", () => {
  test("new inquiries, reviews to approve, pending requests, waiting drafts and stuck mints — nothing else", async () => {
    resetMemoryDb({
      inquiries: [
        { _id: new ObjectId(), name: "New", message: "M", status: "new", createdAt: T0 },
        { _id: new ObjectId(), name: "Archived", message: "M", status: "new", isArchived: true, createdAt: T0 },
        { _id: new ObjectId(), name: "Answered", message: "M", status: "in-progress", createdAt: T0 },
      ],
      testimonials: [
        { _id: new ObjectId(), name: "Waiting", review: "R", isApproved: false, createdAt: T0 },
        { _id: new ObjectId(), name: "Approved", review: "R", isApproved: true, createdAt: T0 },
      ],
      removal_requests: [
        { _id: new ObjectId(), personId: "p1", personName: "Lin", reason: "R", status: "pending", createdAt: T0 },
        { _id: new ObjectId(), personId: "p2", personName: "Ray", reason: "R", status: "approved", createdAt: T0 },
      ],
      blog_posts: [
        { _id: new ObjectId(), title: "Waiting", awaitingReview: true, isPublished: false, createdAt: T0 },
        { _id: new ObjectId(), title: "Published", awaitingReview: true, isPublished: true, createdAt: T0 },
      ],
      nft_drafts: [
        { _id: new ObjectId(), title: "Stuck", network: TEZOS_CONTRACTS.network, state: "built", updatedAt: minutes(-20) },
        { _id: new ObjectId(), title: "Running", network: TEZOS_CONTRACTS.network, state: "built", updatedAt: minutes(-2) },
        { _id: new ObjectId(), title: "Open", network: TEZOS_CONTRACTS.network, state: "open", updatedAt: minutes(-60) },
      ],
      page_sections: [home([IMAGE])],
    });
    memory.unique.admin_alerts = ["openKey"];
    expect(await ensureAttentionAlerts(db, T0)).toBe(5);
    const titles = (await loadAdminAlerts(db)).open.map((alert) => alert.title).sort();
    expect(titles).toEqual([
      "Blog draft ready: “Waiting”",
      "New inquiry from New",
      "New review from Waiting",
      "Removal request for Lin",
      "The mint of “Stuck” didn't finish",
    ]);
    expect(await ensureAttentionAlerts(db, minutes(1))).toBe(0);
  });

  test("runs at most every 5 minutes per server instance, and never fails the data check", async () => {
    resetMemoryDb({ inquiries: [{ _id: new ObjectId(), name: "New", message: "M", status: "new", createdAt: T0 }], page_sections: [home([IMAGE])] });
    memory.unique.admin_alerts = ["openKey"];
    const later = new Date("2030-01-01T00:00:00Z");
    await ensureAttentionAlertsIfDue(db, later);
    expect(docs()).toHaveLength(1);
    memory.collections.inquiries!.push({ _id: new ObjectId(), name: "Next", message: "M", status: "new", createdAt: T0 });
    await ensureAttentionAlertsIfDue(db, new Date(later.getTime() + 60_000));
    expect(docs()).toHaveLength(1);
    memory.failWritesTo.add("admin_alerts");
    await expect(ensureAttentionAlertsIfDue(db, new Date(later.getTime() + 6 * 60_000))).resolves.toBeUndefined();
  });
});

describe("the homepage missing an image", () => {
  test("open while any image is missing, read and back to normal once the page is whole", async () => {
    resetMemoryDb({ page_sections: [home([NO_IMAGE])] });
    memory.unique.admin_alerts = ["openKey"];
    await syncPageImageAlert(db, T0);
    expect(docs()).toHaveLength(1);
    expect(docs()[0]).toMatchObject({ key: "page-image:home", state: "open", title: "Home is missing 1 image", place: { page: "/admin/pages", row: "home" } });

    await syncPageImageAlert(db, minutes(1));
    expect(docs()).toHaveLength(1);

    memory.collections.page_sections = [home([IMAGE])];
    await syncPageImageAlert(db, minutes(2), "Mac · Safari");
    expect(docs()[0]).toMatchObject({ state: "open", readAt: minutes(2), normalAt: minutes(2) });
  });

  test("archived while still missing, it isn't raised again until the page is whole and loses an image again", async () => {
    resetMemoryDb({ page_sections: [home([NO_IMAGE])] });
    memory.unique.admin_alerts = ["openKey"];
    await syncPageImageAlert(db, T0);
    await actOnAlert(db, docs()[0]!._id, { action: "archive", note: null, by: "Mac · Safari" }, minutes(1));
    await syncPageImageAlert(db, minutes(2));
    expect(docs()).toHaveLength(1);
  });
});

describe("opening or acting on the thing reads its alerts", () => {
  test("by its row: only the alerts placed there", async () => {
    await keepAlert(db, inquiryAlertInput({ id: "i1", name: "Sara", message: "Hi." }), T0);
    await keepAlert(db, inquiryAlertInput({ id: "i2", name: "Ali", message: "Hi." }), T0);
    expect(await readAlertsAt(db, "/admin/inquiries", "i1", "Mac · Safari", minutes(1))).toBe(1);
    expect(docs().map((doc) => [doc.key, Boolean(doc.readAt)])).toEqual([
      ["inquiry:i1", true],
      ["inquiry:i2", false],
    ]);
    expect(await readAlertsAt(db, "/admin/inquiries", "i1", "Mac · Safari", minutes(2))).toBe(0);
  });

  test("by its key: a mint finished or discarded", async () => {
    await keepAlert(db, mintAlertInput({ id: "d1", title: "Muse" }), T0);
    expect(await readAlertsByKey(db, ["mint:d1"], null, minutes(1))).toBe(1);
    expect(docs()[0]!.readAt).toEqual(minutes(1));
    expect(docs()[0]!.state).toBe("open");
    expect(keys()).toEqual(["mint:d1"]);
  });
});

describe("a watch that stopped running", () => {
  function watchRan(contractsAt: Date, checksAt: Date) {
    memory.collections.watch_state = [
      { _id: contractsStateId(), cursor: 1, checkedAt: contractsAt, failingSince: null, failingAlerted: false, retry: null },
      { _id: "checks", runAt: checksAt, sources: {} },
    ] as never;
  }
  type WatchDoc = Doc & { title: string; source: string; severity: string; lines: string[]; steps: { kind: string }[] };
  const watchDocs = () => docs() as WatchDoc[];

  test("a check that hasn't run is one yellow alert saying since when, raised once; the rest says nothing", async () => {
    watchRan(minutes(-30), minutes(-10));
    await syncWatchStoppedAlerts(db, T0);
    await syncWatchStoppedAlerts(db, minutes(15));
    expect(keys()).toEqual(["watch:contracts"]);
    const [alert] = watchDocs();
    expect(alert).toMatchObject({ title: "Your contracts aren't being checked", source: "watch", severity: "warning", normalAt: null });
    expect(alert!.lines[0]).toMatch(/^Not since .+ Dubai time\. Until it works again, sales and votes don't reach you\.$/);
    expect(alert!.steps.map((step) => step.kind)).toEqual(["found"]);
  });

  test("the domain and wallet checks stopping is its own alert", async () => {
    watchRan(minutes(-5), minutes(-45));
    await syncWatchStoppedAlerts(db, T0);
    expect(keys()).toEqual(["watch:checks"]);
    expect(watchDocs()[0]).toMatchObject({ title: "Your domains and wallets aren't being checked", source: "watch" });
  });

  test("running again ends it; it stays open until he archives it", async () => {
    watchRan(minutes(-30), minutes(-10));
    await syncWatchStoppedAlerts(db, T0);
    watchRan(minutes(1), minutes(1));
    await syncWatchStoppedAlerts(db, minutes(2));
    expect(watchDocs()[0]).toMatchObject({ state: "open", normalAt: minutes(2) });
  });

  test("the watch's own alert that TzKT stopped answering is the same alert, left as the watch wrote it", async () => {
    await keepChecksStopped(db, { title: "Can't read your contracts now", body: "TzKT.", lines: ["TzKT hasn't answered."], url: "/admin/alerts" }, T0);
    watchRan(minutes(-60), minutes(-10));
    await syncWatchStoppedAlerts(db, minutes(10));
    expect(keys()).toEqual(["watch:contracts"]);
    expect(watchDocs()[0]!.lines).toEqual(["TzKT hasn't answered."]);
  });

  test("a watch that never ran raises nothing", async () => {
    await syncWatchStoppedAlerts(db, T0);
    expect(keys()).toEqual([]);
  });
});
