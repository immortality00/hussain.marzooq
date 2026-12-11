// Time until a moment, as a running timer with seconds: "04:13:45", "2d 04:13:45". Null once it has passed or for
// no moment.

const two = (value: number) => String(value).padStart(2, "0");

export function timerText(target: string | null, now: number): string | null {
  if (!target) return null;
  const end = Date.parse(target);
  if (Number.isNaN(end) || end <= now) return null;
  const seconds = Math.ceil((end - now) / 1000);
  const days = Math.floor(seconds / 86_400);
  const clock = `${two(Math.floor((seconds % 86_400) / 3_600))}:${two(Math.floor((seconds % 3_600) / 60))}:${two(seconds % 60)}`;
  return days ? `${days}d ${clock}` : clock;
}

/** A moment in the visitor's own time zone and words: "11 Dec 2026, 14:31". Browser only (the server's zone isn't theirs). */
export const localDateTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
