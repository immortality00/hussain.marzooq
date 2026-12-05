import { isUnread, SEVERITY_WORDS, SOURCE_WORDS, type AlertItem } from "@/lib/alerts";
import { cn } from "@/lib/utils";
import { AlertMark } from "./AlertMark";
import { alertMoment, alertTime, SEVERITY_TEXT } from "./alert-view";

/** The mark, the words and the time of an alert row on the Alerts screen. */
export const ALERT_ROW_GRID =
  "grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-x-3 gap-y-0.5 text-sm sm:grid-cols-[1rem_minmax(0,1fr)_auto]";

/** Where it stands, in a few words: looking into it, back to normal, seen again. */
function standing(alert: AlertItem): string[] {
  return [
    SOURCE_WORDS[alert.source],
    alert.repeats ? `Seen ${alert.repeats + 1} times` : null,
    alert.state === "investigating" ? "Looking into it" : null,
    alert.normalAt && alert.state !== "closed" ? "Back to normal" : null,
  ].filter((part): part is string => part !== null);
}

/** An alert in one line or two, in its colour — red serious, yellow to look at, none for news. Until he opens it (and
 * again once it is seen again or goes back to normal) it is bold, with a dot; once read, plain. */
export function AlertSummary({ alert }: { alert: AlertItem }) {
  const unread = isUnread(alert);
  const moment = alertMoment(alert);
  return (
    <>
      <AlertMark severity={alert.severity} unread={unread} className="mt-0.5" />
      <span className="block min-w-0 wrap-anywhere">
        <span className="sr-only">
          {SEVERITY_WORDS[alert.severity]}
          {unread ? ", unread" : ""}:{" "}
        </span>
        <span className={cn(unread ? "font-semibold" : "font-normal", SEVERITY_TEXT[alert.severity])}>{alert.title}</span>
        <span className={unread ? "text-foreground" : "text-muted-foreground"}> — {alert.body}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{standing(alert).join(" · ")}</span>
      </span>
      <time dateTime={moment} className="col-start-2 font-mono text-[11px] tabular-nums text-muted-foreground sm:col-start-3 sm:pt-0.5">
        {alertTime(moment)}
      </time>
    </>
  );
}
