// @vitest-environment jsdom
import { existsSync } from "node:fs";
import { beforeEach, describe, expect, test, vi } from "vitest";

// A browser remembers a wallet connection with its network, and Beacon sends every request to that network. The day the
// site moves to mainnet, a connection made on it before must not send a purchase to the test network (and the tests run
// on the test network, so here the other one is mainnet).

type Account = { address: string; network?: { type: string } };
const HERE: Account = { address: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP", network: { type: "shadownet" } };
const ELSEWHERE: Account = { address: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", network: { type: "mainnet" } };

const wallet = vi.hoisted(() => ({
  active: undefined as { address: string; network?: { type: string } } | undefined,
  answers: undefined as { address: string; network?: { type: string } } | undefined,
  log: [] as string[],
  options: undefined as { name?: string; iconUrl?: string; appUrl?: string } | undefined,
  listener: null as null | ((account: unknown) => void),
}));

vi.mock("@ecadlabs/beacon-ui", () => ({ getiOSList: () => [] }));
vi.mock("@ecadlabs/beacon-transport-walletconnect", () => ({ WalletConnectCommunicationClient: class {} }));
vi.mock("@/lib/client/tezos-rpc", () => ({ nodeWithBackup: () => "node" }));
vi.mock("@taquito/taquito", () => ({
  OpKind: {},
  TezosToolkit: class {
    setWalletProvider() {}
    wallet = { batch: () => wallet.log.push("batch"), at: async () => ({ methodsObject: {} }), pkh: async () => "sender", pk: async () => "key" };
  },
}));
vi.mock("@taquito/beacon-wallet", () => ({
  BeaconEvent: { ACTIVE_ACCOUNT_SET: "set", OPERATION_REQUEST_SENT: "sent" },
  BeaconWallet: class {
    constructor(options: typeof wallet.options) {
      wallet.options = options;
      wallet.log.push("new wallet");
    }
    client = {
      getActiveAccount: async () => wallet.active,
      subscribeToEvent: async (event: string, listener: (account: unknown) => void) => {
        if (event === "set") wallet.listener = listener;
      },
    };
    requestPermissions = async () => {
      wallet.log.push("asked");
      wallet.active = wallet.answers;
    };
    disconnect = async () => {
      wallet.log.push("let go");
      wallet.active = undefined;
    };
  },
}));

const load = () => import("@/lib/client/tezos-wallet");

beforeEach(() => {
  vi.resetModules();
  wallet.active = wallet.answers = undefined;
  wallet.log.length = 0;
});

test("a wallet is told the site's name, its logo and its address", async () => {
  const { activeWalletAddress } = await load();
  await activeWalletAddress();
  expect(wallet.options).toMatchObject({ name: "Hussain.Art", appUrl: window.location.origin });
  // Kukai takes https pictures only and fetches them itself: the live site's address, and a file that is really there.
  const logo = new URL(wallet.options!.iconUrl!);
  expect(logo.origin).toBe("https://hussain.art");
  expect(existsSync(`public${logo.pathname}`)).toBe(true);
});

describe("a connection remembered from the other network", () => {
  test("counts as not connected, on the page and for the wallet's own announcements", async () => {
    wallet.active = ELSEWHERE;
    const { activeWalletAddress, onWalletAccount } = await load();
    const heard: (string | null)[] = [];
    onWalletAccount((address) => heard.push(address));
    expect(await activeWalletAddress()).toBeNull();
    wallet.listener!(ELSEWHERE);
    wallet.listener!(HERE);
    expect(heard).toEqual([null, HERE.address]);
  });

  test("is let go before connecting, and the new one is asked for this network", async () => {
    wallet.active = ELSEWHERE;
    wallet.answers = HERE;
    const { connectWallet, activeWalletAddress } = await load();
    expect(await connectWallet()).toBe(HERE.address);
    expect(wallet.log).toEqual(["new wallet", "let go", "new wallet", "asked"]);
    expect(await activeWalletAddress()).toBe(HERE.address);
  });

  test("never sends anything", async () => {
    wallet.active = ELSEWHERE;
    const { sendCalls } = await load();
    await expect(sendCalls([{ contract: "KT1", entrypoint: "buy", args: null }])).rejects.toThrow("Connect your wallet again.");
    expect(wallet.log).not.toContain("batch");
  });
});

test("a wallet that answers for the other network is refused in words", async () => {
  wallet.answers = ELSEWHERE;
  const { connectWallet } = await load();
  await expect(connectWallet()).rejects.toThrow("That wallet is on another network. Set it to Shadownet, then connect again.");
});

test("a remembered connection of this network is used as it is, and a wallet that names no network is accepted", async () => {
  wallet.active = HERE;
  const { activeWalletAddress, connectWallet, accountHere } = await load();
  expect(await activeWalletAddress()).toBe(HERE.address);
  wallet.active = undefined;
  wallet.answers = HERE;
  await connectWallet();
  expect(wallet.log).toEqual(["new wallet", "asked"]);
  expect(accountHere<Account>({ address: "tz1" })).toEqual({ address: "tz1" });
  expect(accountHere(undefined)).toBeNull();
});
