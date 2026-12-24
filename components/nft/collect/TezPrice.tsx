import { CurrencyMark } from "@/components/nft/CurrencyMark";
import { FREE_MUTEZ, mutezToTez } from "@/lib/nft/mint-fields";

/** A tez amount, exact, with its mark, or its code ("XTZ") when `named`; Free for a free artwork's 1 mutez (`free` keeps
 * a free total Free). */
export function TezPrice({ mutez, free = false, named = false }: { mutez: number; free?: boolean; named?: boolean }) {
  if (free || mutez <= FREE_MUTEZ) return <>Free</>;
  return (
    <span className="whitespace-nowrap">
      {mutezToTez(mutez)} {named ? "XTZ" : <CurrencyMark currency="XTZ" />}
    </span>
  );
}
