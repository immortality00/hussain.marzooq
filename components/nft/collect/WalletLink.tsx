import { explorerUrl, shortWallet, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

/** The window's small links (a wallet, an operation): underlined on hover. */
export const QUIET_LINK = "underline-offset-4 hover:text-foreground hover:underline";

/** A wallet by name: the artist's own by his, any other by its short address. */
export function WalletName({ address }: { address: string }) {
  return address === TEZOS_CONTRACTS.creator ? <>Hussain Marzooq</> : <span className="font-mono">{shortWallet(address)}</span>;
}

/** The same, linked to the wallet on TzKT. */
export function WalletLink({ address }: { address: string | null }) {
  if (!address) return null;
  return (
    <a href={explorerUrl(address)} target="_blank" rel="noopener noreferrer" data-no-transition className={QUIET_LINK}>
      <WalletName address={address} />
    </a>
  );
}
