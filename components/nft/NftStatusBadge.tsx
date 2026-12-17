import { isStamped, SECONDARY_LABEL, statusLabel, type ShownStatus } from "./lib";

/**
 * The status on the artwork itself, in dark glass, with a pulse while it is available — the
 * card's badge, used by the popup too. The card shows a sold or ended piece with its stamp instead. `secondary`:
 * collectors list copies of it, said on a second line.
 */
export function NftStatusBadge({
  status,
  withSold = false,
  secondary = false,
}: {
  status: ShownStatus;
  withSold?: boolean;
  secondary?: boolean;
}) {
  if (isStamped(status) && !withSold) return null;

  return (
    <span
      className={`inline-flex flex-col gap-0.5 border border-white/25 bg-black/50 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.2em] text-white backdrop-blur-[6px] ${secondary ? "rounded-2xl py-1.5" : "rounded-full"}`}
    >
      <span className="inline-flex items-center gap-2">
        {status === "available" ? (
          <span className="hm-nft-pulse relative inline-block h-1.5 w-1.5 rounded-full bg-white text-white" />
        ) : null}
        {statusLabel(status)}
      </span>
      {secondary ? <span className="text-white/75">{SECONDARY_LABEL}</span> : null}
    </span>
  );
}
