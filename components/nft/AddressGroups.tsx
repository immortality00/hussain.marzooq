import { addressGroups } from "@/lib/nft/send-address";
import { cn } from "@/lib/utils";

/**
 * An address shown back in full before copies are sent to it, in groups of five, so every character can be read and
 * compared with the one its owner gave (a lookalike differs only in the middle).
 */
export function AddressGroups({ address, className }: { address: string; className?: string }) {
  return (
    <p className={cn("font-mono text-base leading-7 tracking-wide break-all", className)} aria-label={address}>
      {addressGroups(address).map((group, index) => (
        <span key={index} aria-hidden className="mr-2 inline-block last:mr-0">
          {group}
        </span>
      ))}
    </p>
  );
}

/** What the chain says about an address worth a second look (a contract, never used, never sent to before). */
export function AddressWarnings({ warnings, className }: { warnings: string[]; className?: string }) {
  if (!warnings.length) return null;
  return (
    <ul className={cn("space-y-1 rounded-2xl px-4 py-3 text-sm ring-1 ring-foreground/15", className)}>
      {warnings.map((warning) => (
        <li key={warning}>{warning}</li>
      ))}
    </ul>
  );
}
