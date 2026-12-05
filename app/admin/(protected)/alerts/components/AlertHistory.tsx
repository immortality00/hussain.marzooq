import { STEP_WORDS, stepAuthor, type AlertItem } from "@/lib/alerts";
import { alertTime } from "@/components/admin/alerts/alert-view";

/** Who did what to an alert, newest first: the watch's or the site's own steps, and his answers with the device and his
 * note. */
export function AlertHistory({ alert }: { alert: AlertItem }) {
  const steps = [...alert.steps].reverse();
  return (
    <section aria-label="History" className="space-y-2">
      <h3 className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">History</h3>
      <ol className="space-y-2 border-l pl-4">
        {steps.map((step, index) => (
          <li key={`${step.at}:${step.kind}:${index}`} className="relative text-sm">
            <span className="absolute -left-[1.3rem] top-1.5 size-2 rounded-full bg-border" aria-hidden="true" />
            <p className="wrap-anywhere">
              <span className="font-medium">{STEP_WORDS[step.kind]}</span>
              <span className="text-muted-foreground"> · {stepAuthor(step.by, alert.source)}</span>
            </p>
            <time dateTime={step.at} className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {alertTime(step.at)}
            </time>
            {step.note ? <p className="mt-1 whitespace-pre-wrap rounded-xl bg-muted px-3 py-2 wrap-anywhere">{step.note}</p> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
