import { alertTime } from "@/components/admin/alerts/alert-view";
import { STEP_WORDS, stepAuthor, type AlertItem } from "@/lib/alerts";

/** His notes on an alert, newest first, shown on its row without opening it: each with what he did, the device and
 * when. */
export function AlertComments({ alert }: { alert: AlertItem }) {
  const notes = alert.steps.filter((step) => step.note).reverse();
  if (!notes.length) return null;
  return (
    <ul aria-label={`Notes on “${alert.title}”`} className="space-y-2 px-4 pb-3 pl-[4.75rem]">
      {notes.map((step, index) => (
        <li key={`${step.at}:${index}`} className="text-sm">
          <p className="whitespace-pre-wrap rounded-xl bg-muted px-3 py-2 wrap-anywhere">{step.note}</p>
          <p className="mt-1 text-xs text-muted-foreground wrap-anywhere">
            {[step.kind === "note" ? null : STEP_WORDS[step.kind], stepAuthor(step.by, alert.source)].filter(Boolean).join(" · ")}
            {" · "}
            <time dateTime={step.at} className="font-mono tabular-nums">
              {alertTime(step.at)}
            </time>
          </p>
        </li>
      ))}
    </ul>
  );
}
