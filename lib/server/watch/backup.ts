import { getStore } from "@netlify/blobs";
import { BACKUP_PREFIX, BACKUP_STORE, latestBackupKey } from "@/lib/server/db-backup";
import { utcDate } from "@/lib/watch-message";
import type { SourceResult } from "@/lib/watch-findings";

// Every 10 minutes: last night's copy of the database is there (netlify/functions/db-backup.mts, 03:00 UTC). When that
// job fails it only writes to its own log, so nothing else would say so.

const RUNS_AT = "T03:00:00Z";
const LATE_AFTER_MS = 26 * 60 * 60_000;
const MAKE_ONE = "Make a copy now: in Netlify, open Functions → db-backup and press Run now.";

export async function checkBackup(now: Date): Promise<SourceResult> {
  const { blobs } = await getStore(BACKUP_STORE).list({ prefix: BACKUP_PREFIX });
  const newest = latestBackupKey(blobs.map((blob) => blob.key));
  const madeAt = newest ? Date.parse(`${newest.slice(BACKUP_PREFIX.length).split(".")[0]}${RUNS_AT}`) : null;
  if (madeAt !== null && now.getTime() - madeAt <= LATE_AFTER_MS) return { ok: true, findings: [] };
  return {
    ok: true,
    findings: [
      {
        key: "backup:daily",
        ...(madeAt === null
          ? { title: "Your site has no backup", text: `There is no copy of its data. ${MAKE_ONE}` }
          : {
              title: "Last night's backup is missing",
              text: `The newest copy of your site's data is from ${utcDate(madeAt)}. Nothing is lost on your site. ${MAKE_ONE}`,
            }),
        solved: { title: "Your site is backed up again", text: "A new copy of its data is saved." },
      },
    ],
  };
}
