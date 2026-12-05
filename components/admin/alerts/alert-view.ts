import type { AlertItem, AlertSeverity } from "@/lib/alerts";

// How an alert looks wherever it shows (the Alerts screen, the dashboard): red for serious, yellow to look at, no
// colour for news.

export const SEVERITY_TEXT: Record<AlertSeverity, string> = {
  serious: "text-destructive",
  warning: "text-amber-700 dark:text-amber-300",
  news: "text-foreground",
};

export const SEVERITY_BOX: Record<AlertSeverity, string> = {
  serious: "border-destructive/40 bg-destructive/10 text-destructive",
  warning: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  news: "border-border text-muted-foreground",
};

export function alertTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** When it last moved: closed, or last seen or answered. */
export const alertMoment = (alert: AlertItem) => (alert.state === "closed" && alert.closedAt ? alert.closedAt : alert.updatedAt);
