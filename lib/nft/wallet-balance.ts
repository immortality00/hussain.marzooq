import { mutezToTez } from "./mint-fields";

// A wallet of the collection pays a network fee for every transaction it signs — the guardian's pause of every sale
// in an emergency included. Under 1 tez the watch alerts, and the Collections page marks the wallet.

export const LOW_BALANCE_MUTEZ = 1_000_000;

export const isLowBalance = (mutez: number) => mutez < LOW_BALANCE_MUTEZ;

/** "844.58 tez": two decimals at most, rounded down. */
export function balanceText(mutez: number): string {
  return `${mutezToTez(Math.floor(Math.max(0, mutez) / 10_000) * 10_000)} tez`;
}

/** Royalties worth an alert: anyone can send the payout contract a speck of oXTZ, and sending it on costs a fee. */
export const ROYALTIES_ALERT_MUTEZ = 10_000;

/** "1.25 oXTZ": an exact amount of objkt's wrapped tez (6 decimals, like tez). */
export const wrappedText = (mutez: number) => `${mutezToTez(mutez)} oXTZ`;
