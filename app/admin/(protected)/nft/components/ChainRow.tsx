import type { ReactNode } from "react";
import { SEVERITY_BOX, SEVERITY_TEXT } from "@/components/admin/alerts/alert-view";
import { PlaceBadge, targetedProps, usePlace } from "@/components/admin/alerts/place";
import { FOCUS_ATTRIBUTE } from "@/lib/client/list-return";
import { explorerUrl } from "@/lib/nft/tezos-contracts";
import { balanceText, isLowBalance } from "@/lib/nft/wallet-balance";
import { cn } from "@/lib/utils";

/** A row of a Collections page section, on one line where the screen allows: its name, what the chain holds and what
 * can be done, and at the end the badge of its unread alerts and a short fact (a balance, a count, a state) — on a
 * phone they sit beside the name. `focusId` is what an alert's link opens, outlined while the address points at it. */
export function ChainRow({ title, aside, focusId, children }: { title: string; aside?: ReactNode; focusId?: string; children: ReactNode }) {
  const { page, targeted } = usePlace(focusId);
  return (
    <div
      {...(focusId ? { [FOCUS_ATTRIBUTE]: focusId } : {})}
      {...targetedProps(targeted)}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1.5 px-5 py-3 lg:grid-cols-[8.5rem_minmax(0,1fr)_auto]"
    >
      <p className="text-sm font-medium lg:col-start-1 lg:row-start-1">{title}</p>
      <div className="flex items-start justify-end gap-2 text-right lg:col-start-3 lg:row-start-1">
        {page && focusId ? <PlaceBadge page={page} row={focusId} /> : null}
        {aside}
      </div>
      <div className="col-span-2 min-w-0 space-y-2 lg:col-span-1 lg:col-start-2 lg:row-start-1">{children}</div>
    </div>
  );
}

/** An address, opening on TzKT, with what it is (`label`: the Sale contract as a minter). */
export function ChainAddress({ value, label }: { value: string; label?: string }) {
  return (
    <a
      href={explorerUrl(value)}
      target="_blank"
      rel="noopener noreferrer"
      className="block font-mono text-xs leading-5 underline underline-offset-4 wrap-anywhere"
    >
      {value}
      {label ? <span className="font-sans text-muted-foreground"> · {label}</span> : null}
    </a>
  );
}

/** What a row says; red while it is a change under way that can still pass. */
export function ChainLines({ lines, attention = false }: { lines: string[]; attention?: boolean }) {
  if (!lines.length) return null;
  return (
    <ul className={cn("space-y-1 text-sm", attention ? cn("rounded-xl border px-3 py-2", SEVERITY_BOX.serious) : "text-muted-foreground")}>
      {lines.map((line) => (
        <li key={line} className="wrap-anywhere">
          {line}
        </li>
      ))}
    </ul>
  );
}

/** A short fact at the end of a row, coloured when it needs attention: red (every sale paused), yellow (a wallet low). */
export function ChainFact({
  attention,
  mono = false,
  children,
}: {
  attention?: "serious" | "warning";
  mono?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={cn("text-xs leading-5 tabular-nums", mono && "font-mono", attention ? SEVERITY_TEXT[attention] : "text-muted-foreground")}>
      {children}
    </span>
  );
}

/** What a wallet holds, marked when it may not pay for its next transaction. */
export function ChainBalance({ mutez }: { mutez: number | undefined }) {
  if (mutez === undefined) return null;
  const low = isLowBalance(mutez);
  return (
    <ChainFact mono attention={low ? "warning" : undefined}>
      {balanceText(mutez)}
      {low ? " — under 1 tez" : ""}
    </ChainFact>
  );
}
