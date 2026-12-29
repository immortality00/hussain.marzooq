import { CurrencyMark } from "@/components/nft/CurrencyMark";
import type { OfferCurrency } from "@/lib/nft/market-offers";
import { FREE_MUTEZ, mutezToTez } from "@/lib/nft/mint-fields";

type Props = { mutez: number; free?: boolean; named?: boolean; exact?: boolean; currency?: OfferCurrency };

/** A tez amount, exact, with its mark, or its code ("XTZ") when `named`; Free for a free artwork's 1 mutez (`free` keeps
 * a free total Free), unless `exact` (a share of an amount). An amount in objkt's wrapped tez always says oXTZ. */
export function TezPrice({ mutez, free = false, named = false, exact = false, currency = "XTZ" }: Props) {
  if (currency === "oXTZ") return <span className="whitespace-nowrap">{mutezToTez(mutez)} oXTZ</span>;
  if (!exact && (free || mutez <= FREE_MUTEZ)) return <>Free</>;
  return (
    <span className="whitespace-nowrap">
      {mutezToTez(mutez)} {named ? "XTZ" : <CurrencyMark currency="XTZ" />}
    </span>
  );
}
