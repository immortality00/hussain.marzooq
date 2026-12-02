import { CircleDashed, ShieldAlert, ShieldCheck } from "lucide-react";
import type { WatchStatus } from "@/lib/server/watch/state";

function when(iso: string) {
  return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** The scheduled watch on the Security card: the contracts' events, the domains and the wallets' balances. */
export function WatchStatusLine({ status }: { status: WatchStatus }) {
  if (status.state !== "attention") {
    const Icon = status.state === "ok" ? ShieldCheck : CircleDashed;
    return (
      <p className="flex items-center gap-3 text-muted-foreground">
        <Icon className="size-4 shrink-0" />
        {status.state === "ok" ? "Contracts and domains watched." : "Contracts and domains not checked yet."}
      </p>
    );
  }

  const lines = [
    status.contractsStoppedAt ? `Contract checks stopped — last at ${when(status.contractsStoppedAt)}.` : null,
    status.checksStoppedAt ? `Domain and wallet checks stopped — last at ${when(status.checksStoppedAt)}.` : null,
    ...status.problems,
  ].filter((line): line is string => line !== null);

  return (
    <div className="flex gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-amber-700 dark:text-amber-300">
      <ShieldAlert className="mt-0.5 size-4 shrink-0" />
      <ul className="min-w-0 flex-1 space-y-1">
        {lines.map((line) => (
          <li key={line} className="wrap-anywhere">
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}
