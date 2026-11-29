import type { ReactNode } from "react";
import { explorerUrl } from "@/lib/nft/tezos-contracts";

/** A row of the wallets panel: its name beside what the chain holds and what can be done. */
export function ChainRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-2 p-4 md:grid-cols-[9rem_minmax(0,1fr)] md:gap-4">
      <p className="text-sm font-medium">{title}</p>
      <div className="min-w-0 space-y-3">{children}</div>
    </div>
  );
}

/** An address, opening on TzKT. */
export function ChainAddress({ value, label }: { value: string; label?: string }) {
  return (
    <a
      href={explorerUrl(value)}
      target="_blank"
      rel="noopener noreferrer"
      className="block font-mono text-xs underline underline-offset-4 wrap-anywhere"
    >
      {value}
      {label ? <span className="font-sans text-muted-foreground"> · {label}</span> : null}
    </a>
  );
}

export function ChainLines({ lines }: { lines: string[] }) {
  if (!lines.length) return null;
  return (
    <ul className="space-y-1 text-sm text-muted-foreground">
      {lines.map((line) => (
        <li key={line} className="wrap-anywhere">
          {line}
        </li>
      ))}
    </ul>
  );
}
