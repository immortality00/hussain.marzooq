// Time until a moment, short: "2d 4h", "3h 12m", "12m", "45s". Null once it has passed or for no moment.

export function timeLeft(target: string | null, now: number): string | null {
  if (!target) return null;
  const end = Date.parse(target);
  if (Number.isNaN(end) || end <= now) return null;
  const seconds = Math.ceil((end - now) / 1000);
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (days) return hours ? `${days}d ${hours}h` : `${days}d`;
  if (hours) return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
  if (minutes) return `${minutes}m`;
  return `${seconds}s`;
}
