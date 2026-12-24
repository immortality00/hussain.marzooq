"use client";

import { useEffect, useSyncExternalStore } from "react";
import { chainFailure } from "@/lib/nft/contract-errors";
import { activeWalletAddress, connectWallet, disconnectWallet, hasStoredWallet, onWalletAccount } from "@/lib/client/tezos-wallet";

// The connected wallet, shared by every wallet screen of a page: connecting on the Collections page shows on
// the media editor too; on the NFT page, the Buy panel and its window. One store for the page.

type WalletState = {
  address: string | null;
  busy: boolean;
  /** Busy letting a wallet go: its account clears at once, but closing its relay connection can take half a minute. */
  disconnecting: boolean;
  error: string | null;
  restored: boolean;
};

let current: WalletState = { address: null, busy: false, disconnecting: false, error: null, restored: false };
const listeners = new Set<() => void>();
const SERVER: WalletState = { address: null, busy: false, disconnecting: false, error: null, restored: false };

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
  set({ busy: true, disconnecting: true, error: null });
  try {
    await disconnectWallet();
  } finally {
    set({ address: null, busy: false, disconnecting: false });
  }
}

/**
 * The wallet, for a screen. `restore` (the admin's default) loads the wallet code with the screen when a wallet
 * was connected before; public pages pass false, so no wallet code loads until a collector presses Buy.
 */
export function useTezosWallet({ restore: restoreOnMount = true }: { restore?: boolean } = {}) {
  const state = useSyncExternalStore(subscribe, () => current, () => SERVER);
  useEffect(() => {
    if (restoreOnMount) void restore();
  }, [restoreOnMount]);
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

/** A wallet remembered from an earlier visit, loading the wallet code to read it (a collector's first Buy). */
export async function rememberedWallet(): Promise<string | null> {
  const address = hasStoredWallet() ? await activeWalletAddress().catch(() => null) : null;
  set({ address, restored: true });
  return address;
}

/**
 * A new connection, through the wallet's own window: the collector picks their wallet. The previous one, if
 * any, is let go first. Throws as the wallet does (a cancel included); the caller says what happened.
 */
export async function connectNewWallet(): Promise<string> {
  set({ busy: true, error: null });
  try {
    if (current.address || hasStoredWallet()) await disconnectWallet();
    const address = await connectWallet();
    set({ address, busy: false, restored: true });
    return address;
  } catch (error) {
    set({ address: null, busy: false });
    throw error;
  }
}
