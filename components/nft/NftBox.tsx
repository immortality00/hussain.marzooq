import type { ReactNode } from "react";

/** One box of the NFT window's side panel: a small heading, then its rows. */
export function NftBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border bg-background/50 p-4">
      <div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{title}</div>
      <div className="mt-3">{children}</div>
    </div>
  );
}
