import { beforeEach, describe, expect, test, vi } from "vitest";

// Last night's copy of the database (03:00 UTC): missing once the newest is over 26 hours old.

const { store } = vi.hoisted(() => ({ store: { keys: [] as string[], list: vi.fn(), open: vi.fn() } }));
vi.mock("@netlify/blobs", () => ({ getStore: store.open }));

import { checkBackup } from "@/lib/server/watch/backup";
import { findingLinks, findingSeverity } from "@/lib/alerts";

const findings = async (now: string) => {
  const result = await checkBackup(new Date(now));
  return result.ok ? result.findings : result.error;
};

beforeEach(() => {
  store.keys = ["daily/2026-12-24.json.gz", "daily/2026-12-26.json.gz", "daily/2026-12-25.json.gz"];
  store.list.mockReset().mockImplementation(async () => ({ blobs: store.keys.map((key) => ({ key, etag: "" })) }));
  store.open.mockReset().mockReturnValue({ list: store.list });
});

describe("checkBackup", () => {
  test("nothing to say all day, nor while the next night's copy may still be on its way", async () => {
    expect(await findings("2026-12-26T03:01:00Z")).toEqual([]);
    expect(await findings("2026-12-27T03:05:00Z")).toEqual([]);
    expect(await findings("2026-12-27T05:00:00Z")).toEqual([]);
    expect(store.open).toHaveBeenCalledWith("db-backups");
    expect(store.list).toHaveBeenCalledWith({ prefix: "daily/" });
  });

  test("two hours after a night without one, it says so, how old the newest is and what to press", async () => {
    expect(await findings("2026-12-27T05:01:00Z")).toEqual([
      {
        key: "backup:daily",
        title: "Last night's backup is missing",
        text: "The newest copy of your site's data is from 26 December 2026. Nothing is lost on your site. Make a copy now: in Netlify, open Functions → db-backup and press Run now.",
        solved: { title: "Your site is backed up again", text: "A new copy of its data is saved." },
      },
    ]);
    // Made by hand the same day, it is there again.
    store.keys.push("daily/2026-12-27.json.gz");
    expect(await findings("2026-12-27T08:00:00Z")).toEqual([]);
  });

  test("no copy at all has its own words", async () => {
    store.keys = [];
    expect(await findings("2026-12-27T05:01:00Z")).toMatchObject([
      { title: "Your site has no backup", text: "There is no copy of its data. Make a copy now: in Netlify, open Functions → db-backup and press Run now." },
    ]);
  });

  test("away from Netlify the check can't run, which is no finding", async () => {
    store.open.mockImplementation(() => {
      throw new Error("The environment has not been configured to use Netlify Blobs.");
    });
    await expect(checkBackup(new Date())).rejects.toThrow("Netlify Blobs");
  });

  test("its alert needs a look and opens the page with Run now", () => {
    expect(findingSeverity("backup:daily")).toBe("warning");
    expect(findingLinks("backup:daily")).toEqual([
      { label: "Open db-backup in Netlify", href: "https://app.netlify.com/projects/hussain-marzooq/functions/db-backup" },
    ]);
  });
});
