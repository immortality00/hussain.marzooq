import type { OpKind as OpKinds, TezosToolkit, TransferParams, WalletContract } from "@taquito/taquito";
import type { BeaconWallet, DAppClientOptions } from "@taquito/beacon-wallet";
import type { ContractCall } from "@/lib/nft/contract-calls";
import { isContractRefusal } from "@/lib/nft/contract-errors";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// The admin's Tezos wallet, through Taquito's Beacon wallet (pinned exactly, @ecadlabs/beacon-* inside).
// Loaded only when an NFT screen needs it, never on public pages. Every call is signed in the wallet;
// this code never holds a key. Ending a session is wallet.disconnect(), never clearActiveAccount()
// (Tezos Agora advisory, 2026-03-02). Checked against Taquito's dApp Best Practices Checklist (25.1.3,
// 2026-11-24): one wallet per session, the account followed before any permission is asked, Taquito's
// cached account cleared on every switch, contracts read once, estimates before sending, `applied` checked.

type Session = {
  tezos: TezosToolkit;
  wallet: BeaconWallet;
  opKind: typeof OpKinds;
  /** Each contract's script and entrypoints, fetched once per session (the contracts never change). */
  contracts: Map<string, Promise<WalletContract>>;
};
type Options = DAppClientOptions;

let session: Promise<Session> | null = null;
let accountListener: ((address: string | null) => void) | null = null;

/** Follows the wallet's account (connected, switched in the wallet, cleared), as Beacon reports it. */
export function onWalletAccount(listener: (address: string | null) => void) {
  accountListener = listener;
}

const ACTIVE_ACCOUNT_KEY = "beacon:active-account";

/** A previous connection is remembered, so the wallet code is worth loading to show it. */
export function hasStoredWallet() {
  try {
    return Boolean(window.localStorage.getItem(ACTIVE_ACCOUNT_KEY));
  } catch {
    return false;
  }
}

function load(): Promise<Session> {
  session ??= (async () => {
    const [{ TezosToolkit, OpKind }, { BeaconWallet, BeaconEvent }] = await Promise.all([
      import("@taquito/taquito"),
      import("@taquito/beacon-wallet"),
    ]);
    // Phones pair Kukai Mobile and the Kukai QR code through WalletConnect, which needs the site's own
    // Reown project id (Reown's terms; a shared fallback id is rate-limited). Without one, those two can't pair.
    const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID;
    const wallet = new BeaconWallet({
      name: "Hussain.Art",
      appUrl: window.location.origin,
      network: { type: TEZOS_CONTRACTS.network as NonNullable<Options["network"]>["type"], rpcUrl: TEZOS_CONTRACTS.rpcUrl },
      enableMetrics: false,
      featuredWallets: ["kukai", "temple", "umami"],
      colorMode: (document.documentElement.classList.contains("dark") ? "dark" : "light") as NonNullable<Options["colorMode"]>,
      ...(projectId ? { walletConnectOptions: { projectId } } : {}),
    });
    const tezos = new TezosToolkit(TEZOS_CONTRACTS.rpcUrl);
    tezos.setWalletProvider(wallet);
    // Beacon expects every app to follow the active account through this event, before any permission is
    // asked. Setting the provider again clears the account Taquito keeps in its wallet, prepare and
    // estimate providers, so a switch in the wallet never sends or simulates as the previous account.
    await wallet.client.subscribeToEvent(BeaconEvent.ACTIVE_ACCOUNT_SET, (account) => {
      tezos.setWalletProvider(wallet);
      accountListener?.(account?.address ?? null);
    });
    return { tezos, wallet, opKind: OpKind, contracts: new Map() };
  })().catch((error: unknown) => {
    session = null;
    throw error;
  });
  return session;
}

export async function activeWalletAddress(): Promise<string | null> {
  const { wallet } = await load();
  return (await wallet.client.getActiveAccount())?.address ?? null;
}

export async function connectWallet(): Promise<string> {
  const { wallet } = await load();
  await wallet.requestPermissions();
  return wallet.getPKH();
}

export async function disconnectWallet() {
  if (!session && !hasStoredWallet()) return;
  const { wallet } = await load();
  try {
    await wallet.disconnect();
  } finally {
    // Taquito 25.1.x needs a new wallet instance to connect again after a disconnect.
    session = null;
  }
}

export async function walletPublicKey(): Promise<string> {
  return (await load()).wallet.getPK();
}

export type SentOperation = { hash: string; confirmed: () => Promise<void> };

/**
 * Asks the contracts first, through the node's simulation, as the connected account: a refusal comes back
 * with the contract's own code (SAME_WALLET, BELOW_FLOOR…) and stops here, before the wallet opens —
 * Kukai answers a refused operation with Beacon's bare UNKNOWN_ERROR, which names nothing. Anything else
 * that stops the simulation is left to the wallet's own check, so this never blocks a call that could pass.
 */
async function askContractsFirst({ tezos, opKind }: Session, transfers: TransferParams[]) {
  try {
    // Taquito keeps the first account it saw: read it again, the wallet may have switched accounts.
    await tezos.wallet.pkh({ forceRefetch: true });
    await tezos.wallet.pk({ forceRefetch: true });
    await tezos.estimate.batch(transfers.map((transfer) => ({ kind: opKind.TRANSACTION, ...transfer })));
  } catch (error) {
    if (isContractRefusal(error)) throw error;
  }
}

function contractAt(contracts: Session["contracts"], tezos: TezosToolkit, address: string): Promise<WalletContract> {
  let contract = contracts.get(address);
  if (!contract) {
    contract = tezos.wallet.at(address).catch((error: unknown) => {
      contracts.delete(address);
      throw error;
    });
    contracts.set(address, contract);
  }
  return contract;
}

/** Sends calls as one approval (a batch when there are several) and returns once the wallet has sent it. */
export async function sendCalls(calls: ContractCall[]): Promise<SentOperation> {
  if (calls.length === 0) throw new Error("Nothing to send.");
  const current = await load();
  const { tezos, contracts } = current;
  const methods = [];
  for (const call of calls) {
    const contract = await contractAt(contracts, tezos, call.contract);
    const method = contract.methodsObject[call.entrypoint];
    if (!method) throw new Error(`The contract has no ${call.entrypoint}.`);
    methods.push(method(call.args));
  }
  await askContractsFirst(current, methods.map((method) => method.toTransferParams()));
  const batch = tezos.wallet.batch();
  for (const method of methods) batch.withContractCall(method);
  const op = await batch.send();
  return {
    hash: op.opHash,
    confirmed: async () => {
      await op.confirmation(1);
      const status = await op.status();
      if (status === "applied") return;
      const results = await op.operationResults().catch(() => undefined);
      throw new Error(`The chain refused it (${status}): ${JSON.stringify(results ?? []).slice(0, 2000)}`);
    },
  };
}
