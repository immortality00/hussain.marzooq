import type { OpKind as OpKinds, TezosToolkit, TransferParams, WalletContract } from "@taquito/taquito";
import type { BeaconWallet, DAppClientOptions } from "@taquito/beacon-wallet";
import type { ContractCall } from "@/lib/nft/contract-calls";
import { isBalanceShort, isContractRefusal, SiteRefusal } from "@/lib/nft/contract-errors";
import { NETWORK_LABEL, TEZOS_CONTRACTS, WALLETCONNECT_RELAY } from "@/lib/nft/tezos-contracts";

// The Tezos wallet — the admin's on NFT screens, a collector's once they press Buy — through Taquito's
// Beacon wallet (pinned exactly: 25.2.0 since NFT3i, @ecadlabs/beacon-* 4.9.0-ecad inside). Loaded only when one of
// those needs it, never with a page. Every call is signed in the wallet; this code never holds a key. Ending a session is
// wallet.disconnect(), never clearActiveAccount() (Tezos Agora advisory, 2026-03-02). Checked against
// Taquito's dApp Best Practices Checklist (25.1.3, 2026-11-24): one wallet per session, the account followed
// before any permission is asked, Taquito's cached account cleared on every switch, contracts read once,
// estimates before sending, `applied` checked.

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

/**
 * Kukai has no Android app, but Beacon's window offers "Use App" for it on every phone, and there it leads nowhere.
 * Without the app's entry, choosing Kukai on Android opens it in the browser. The window reads this very list (Beacon's
 * setiOSList changes another copy), so the entry is taken out of it.
 */
export function hideMissingApps(phoneApps: { key: string }[], userAgent: string) {
  if (!/android/i.test(userAgent)) return;
  const at = phoneApps.findIndex((app) => app.key === "kukai_ios");
  if (at >= 0) phoneApps.splice(at, 1);
}

const OTHER_NETWORK = TEZOS_CONTRACTS.network === "mainnet" ? "shadownet" : "mainnet";

/**
 * A browser remembers a connection together with its network, and Beacon sends every request to that network, not to the
 * site's: one made while the site ran on the test network would send a mainnet purchase there. So an account of the
 * other network counts as not connected, and connecting lets it go and asks again.
 */
export function accountHere<T extends { network?: { type?: string } }>(account: T | null | undefined): T | null {
  return account && account.network?.type !== OTHER_NETWORK ? account : null;
}

function load(): Promise<Session> {
  session ??= (async () => {
    const [{ TezosToolkit, OpKind }, { BeaconWallet, BeaconEvent }, { getiOSList }, { nodeWithBackup }] = await Promise.all([
      import("@taquito/taquito"),
      import("@taquito/beacon-wallet"),
      import("@ecadlabs/beacon-ui"),
      import("./tezos-rpc"),
    ]);
    hideMissingApps(getiOSList(), window.navigator.userAgent);
    // Phones pair Kukai Mobile and the Kukai QR code through WalletConnect, which needs the site's own
    // Reown project id. Without one Beacon uses a demo id that is only allowed for tests, so a live build
    // stops (lib/nft/live-build.ts). Its relay is the one the security header allows (WALLET_HOSTS).
    const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID;
    const wallet = new BeaconWallet({
      name: "Hussain.Art",
      appUrl: window.location.origin,
      network: { type: TEZOS_CONTRACTS.network as NonNullable<Options["network"]>["type"], rpcUrl: TEZOS_CONTRACTS.rpcUrls[0] },
      enableMetrics: false,
      featuredWallets: ["kukai", "temple", "umami"],
      colorMode: (document.documentElement.classList.contains("dark") ? "dark" : "light") as NonNullable<Options["colorMode"]>,
      ...(projectId ? { walletConnectOptions: { projectId, relayUrl: WALLETCONNECT_RELAY } } : {}),
    });
    const tezos = new TezosToolkit(nodeWithBackup(TEZOS_CONTRACTS.rpcUrls));
    tezos.setWalletProvider(wallet);
    // Beacon expects every app to follow the active account through this event, before any permission is
    // asked. Setting the provider again clears the account Taquito keeps in its wallet, prepare and
    // estimate providers, so a switch in the wallet never sends or simulates as the previous account.
    await wallet.client.subscribeToEvent(BeaconEvent.ACTIVE_ACCOUNT_SET, (account) => {
      tezos.setWalletProvider(wallet);
      accountListener?.(accountHere(account)?.address ?? null);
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
  return accountHere(await wallet.client.getActiveAccount())?.address ?? null;
}

export async function connectWallet(): Promise<string> {
  let { wallet } = await load();
  const remembered = await wallet.client.getActiveAccount();
  if (remembered && !accountHere(remembered)) {
    await disconnectWallet();
    ({ wallet } = await load());
  }
  await wallet.requestPermissions();
  const address = await activeWalletAddress();
  if (!address) throw new SiteRefusal(`That wallet is on another network. Set it to ${NETWORK_LABEL[TEZOS_CONTRACTS.network]}, then connect again.`);
  return address;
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

/**
 * The id the collection gives the next artwork registered, read from the node at this moment (TzKT can be seconds
 * behind): a mint records the artwork's royalty for offers in the same approval as its registration (NFT3i). Only the
 * admin registers, so nothing can take the id in between; were it stale, the offers contract refuses and nothing lands.
 */
export async function nextTokenId(): Promise<number> {
  const { tezos, contracts } = await load();
  const contract = await contractAt(contracts, tezos, TEZOS_CONTRACTS.collection);
  const storage = await contract.storage<{ next_token_id?: { toNumber?: () => number } }>();
  const id = storage.next_token_id?.toNumber?.();
  if (id === undefined || !Number.isSafeInteger(id) || id < 0) throw new Error("The collection's next token id couldn't be read.");
  return id;
}

export async function walletPublicKey(): Promise<string> {
  return (await load()).wallet.getPK();
}

/**
 * The operation the wallet sent: its hash, as soon as the wallet hands it back. Whether the chain applied it is read
 * from TzKT through the site (the admin's followAdminOperation, the NFT page's followOperation), never by scanning
 * blocks over the node: that scan starts from the moment the wallet was asked, so an approval left waiting a few
 * minutes put it hundreds of slow block reads behind, past Taquito's 3-minute limit (Gate 2, 2026-12-16: a Close
 * applied while the panel said it wasn't).
 */
export type SentOperation = { hash: string; extra?: ExtraCall | null };

/**
 * A call that goes along when it can — sent with the others when the wallet may sign it and the contracts agree to all
 * of them together, left out otherwise: it never keeps the others from going. `asking` / `done`: what to say of it
 * while the wallet is asked, and once the chain has applied it.
 */
export type ExtraCall = { call: ContractCall; signers: string[]; asking: string; done: string };

export type SendOptions = {
  extra?: Promise<ExtraCall | null>;
  /** Called right before the wallet opens, with the extra call going along, or null. */
  onAsking?: (extra: ExtraCall | null) => void;
};

/**
 * Asks the contracts first, through the node's simulation, as the connected account: a refusal comes back
 * with the contract's own code (SAME_WALLET, BELOW_FLOOR, EDITION_FULL…) and stops here, before the wallet
 * opens — Kukai answers a refused operation with Beacon's bare UNKNOWN_ERROR, which names nothing. So does a
 * wallet that can't pay (the tez sent, the fee, the storage). Anything else that stops the simulation (a node
 * out of reach) is left to the wallet's own check, so this never blocks a call that could pass: it answers false.
 */
async function askContractsFirst({ tezos, opKind }: Session, transfers: TransferParams[]): Promise<boolean> {
  try {
    await tezos.estimate.batch(transfers.map((transfer) => ({ kind: opKind.TRANSACTION, ...transfer })));
    return true;
  } catch (error) {
    if (isContractRefusal(error) || isBalanceShort(error)) throw error;
    return false;
  }
}

/** The tez a call carries, in Taquito's terms (mutez, so the amount is exact). */
const sendOptions = (call: ContractCall) =>
  call.amountMutez ? { amount: call.amountMutez, mutez: true } : undefined;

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

/**
 * Sends calls as one approval (a batch when there are several) and returns once the wallet has sent it.
 * Given a function, the calls are built for the account that will sign them, read at this moment (a
 * purchase names its buyer as the recipient: a switch in the wallet can't send the copy elsewhere).
 */
export async function sendCalls(
  calls: ContractCall[] | ((sender: string) => ContractCall[]),
  { extra: offered, onAsking }: SendOptions = {}
): Promise<SentOperation> {
  if (Array.isArray(calls) && calls.length === 0) throw new Error("Nothing to send.");
  const current = await load();
  if (!(await activeWalletAddress())) throw new SiteRefusal("Connect your wallet again.");
  const { tezos, contracts } = current;
  // Taquito keeps the first account it saw: read it again, the wallet may have switched accounts.
  const sender = await tezos.wallet.pkh({ forceRefetch: true });
  await tezos.wallet.pk({ forceRefetch: true });
  const list = typeof calls === "function" ? calls(sender) : calls;
  if (list.length === 0) throw new Error("Nothing to send.");
  const methodOf = async (call: ContractCall) => {
    const contract = await contractAt(contracts, tezos, call.contract);
    const method = contract.methodsObject[call.entrypoint];
    if (!method) throw new Error(`The contract has no ${call.entrypoint}.`);
    return { method: method(call.args), options: sendOptions(call) };
  };
  type Method = Awaited<ReturnType<typeof methodOf>>;
  const agree = (all: Method[]) => askContractsFirst(current, all.map(({ method, options }) => method.toTransferParams(options)));

  const methods: Method[] = [];
  for (const call of list) methods.push(await methodOf(call));

  const wanted = (await offered) ?? null;
  const last = wanted?.signers.includes(sender) ? await methodOf(wanted.call).catch(() => null) : null;
  let extra: ExtraCall | null = null;
  if (last) {
    // Refused with it in: the calls themselves are then asked about alone, for their own answer.
    const agreed = await agree([...methods, last]).catch(() => null);
    if (agreed) {
      methods.push(last);
      extra = wanted;
    } else if (agreed === null) await agree(methods);
  } else await agree(methods);

  onAsking?.(extra);
  const batch = tezos.wallet.batch();
  for (const { method, options } of methods) batch.withContractCall(method, options);
  const op = await batch.send();
  return { hash: op.opHash, extra };
}
