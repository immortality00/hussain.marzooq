import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { ContractEvent, WatchAlertContext } from "@/lib/nft/watch-alerts";

// Events as TzKT gives them, and who the addresses in them are, for the tests of the contracts' alerts.

export const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
export const GUARDIAN = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";
export const PAYOUT_WALLET = "tz1h3rQ8wBxFd8L9B3d7Jhaawu6Z568XU3xY";
export const COLLECTOR = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
export const NEW_WALLET = "tz1iUNoH3Mb5pD8G2w5sSg4b2YkzqW9VbQhR";
export const OUTSIDE = "KT1RJ6PbjHpwc3M5rw5s2Nbmefwbuwbdxton";
/** 14:00 in Dubai. */
export const AT = "2026-12-02T10:00:00Z";

const { collection, sale, payout, offers } = TEZOS_CONTRACTS;

let nextId = 900_000;
export function contractEvent(contract: string, tag: string, payload: unknown, transactionId = 1, timestamp = AT): ContractEvent {
  nextId += 1;
  return { id: nextId, level: 6_180_000, timestamp, contract, tag, payload, transactionId };
}

/** `operations`: each transaction's operation hash, all signed by the admin wallet. */
export function alertContext(operations: Record<number, string> = { 1: "opOne" }, signer: string | null = ADMIN): WatchAlertContext {
  return {
    origins: new Map(Object.entries(operations).map(([id, hash]) => [Number(id), { hash, signer }])),
    names: new Map([
      [ADMIN, "your admin wallet"],
      [GUARDIAN, "your guardian wallet"],
      [PAYOUT_WALLET, "your payout wallet"],
      [collection, "your collection"],
      [sale, "your sale contract"],
      [payout, "your payout contract"],
      [offers, "your offers contract"],
    ]),
    titles: new Map([["0", "Muse"], ["2", "Dune"]]),
    contracts: new Map([[OUTSIDE, { name: "Old offers", maker: ADMIN, since: "2026-11-23T10:00:00Z" }]]),
  };
}
