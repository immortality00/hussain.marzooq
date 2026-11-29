"use client";

import { useEffect, useSyncExternalStore } from "react";
import { chainFailure } from "@/lib/nft/contract-errors";
import { activeWalletAddress, connectWallet, disconnectWallet, hasStoredWallet, onWalletAccount } from "@/lib/client/tezos-wallet";

// The connected wallet, shared by every NFT screen of the admin. One store for the page: connecting on
// the Collections page shows on the media editor too.

type WalletState = { address: string | null; busy: boolean; error: string | null; restored: boolean };

let current: WalletState = { address: null, busy: false, error: null, restored: false };
const listeners = new Set<() => void>();
const SERVER: WalletState = { address: null, busy: false, error: null, restored: false };

function set(next: Partial<WalletState>) {
  current = { ...current, ...next };
  listeners.forEach((listener) => listener());
}

onWalletAccount((address) => set({ address }));

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function restore() {
  if (current.restored) return;
  set({ restored: true });
  if (!hasStoredWallet()) return;
  try {
    set({ address: await activeWalletAddress() });
  } catch {
    set({ address: null });
  }
}

async function connect() {
  set({ busy: true, error: null });
  try {
    set({ address: await connectWallet(), busy: false });
  } catch (error) {
    const failure = chainFailure(error);
    set({ busy: false, error: failure.cancelled ? null : `Not connected: ${failure.text}` });
  }
}

async function disconnect() {
  set({ busy: true, error: null });
  try {
    await disconnectWallet();
  } finally {
    set({ address: null, busy: false });
  }
}

export function useTezosWallet() {
  const state = useSyncExternalStore(subscribe, () => current, () => SERVER);
  useEffect(() => {
    void restore();
  }, []);
  return { ...state, connect, disconnect };
}

/** The connected address, read fresh (a wallet can switch accounts between two actions); asks to connect if none. */
export async function walletForAction(): Promise<string | null> {
  const address = await activeWalletAddress().catch(() => null);
  if (address) {
    set({ address });
    return address;
  }
  await connect();
  return current.address;
}
