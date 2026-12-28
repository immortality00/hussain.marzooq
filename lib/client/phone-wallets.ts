// What collectors with a wallet app on their phone need, and Beacon's wallet library (4.9.0-ecad) doesn't do by itself.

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

type SavedConnection = { expiry: number };
type WalletConnectClient = {
  isSessionValid(saved: SavedConnection): Promise<boolean>;
  start(anew: boolean, generation: number): Promise<unknown>;
  getSignClient(): Promise<{ session: { getAll(): SavedConnection[] } } | undefined>;
};
const lasts = ({ expiry }: SavedConnection) => expiry > Date.now() / 1000;
const mended = new WeakSet<object>();

/**
 * What Beacon does with a saved connection to a wallet app when a page opens again, corrected in two places (both found on
 * Hussain's iPhone, 2026-12-28; its version is pinned, and a test fails if these two methods change their names):
 * it pinged the app and threw the connection away when no answer came in 5 seconds, which an app asleep in the background
 * never gives, so after a reload every purchase had nowhere to go — a saved connection now stays until it expires or the
 * wallet ends it. And with none left to bring back it started a new one nobody had asked for, which then swallowed the
 * answers of the one the person made — now nothing starts until they connect.
 */
export function mendSavedConnections(walletConnect: { prototype: object }) {
  const client = walletConnect.prototype as WalletConnectClient;
  if (mended.has(client)) return;
  mended.add(client);
  const { start } = client;
  client.isSessionValid = async (saved) => lasts(saved);
  client.start = async function (this: WalletConnectClient, anew, generation) {
    if (!anew && !(await this.getSignClient())?.session.getAll().some(lasts)) return undefined;
    return start.call(this, anew, generation);
  };
}

/**
 * Whether the library still holds its connection to a wallet app. The account outlives it — one ended in the wallet, or
 * run out after a week — and a request sent then reaches nobody and says nothing. On a computer the first tab holds the
 * connection for the others (`tabStatus`, Beacon's own word): they send through it and count as connected.
 */
export const appConnected = (walletConnect: object, tabStatus: string) =>
  tabStatus === "SECONDARY_TAB_CONNECTED" ||
  Boolean((walletConnect as { instance?: { currentSession: () => unknown } }).instance?.currentSession());

/** A wallet's app on this phone, by Beacon's own name for it and the link that opens it. */
export type PhoneApp = { name: string; link: string };

const SELECTED_WALLET_KEY = "beacon:last-selected-wallet";

/** The app a person connected with on this phone; null on a computer, or for a wallet that runs in the browser. */
export function selectedApp(phoneApps: { key: string; shortName: string; deepLink?: string }[], userAgent: string): PhoneApp | null {
  if (!/iphone|ipad|ipod|android/i.test(userAgent)) return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(SELECTED_WALLET_KEY) ?? "null") as { key?: unknown; type?: unknown } | null;
    const app = saved?.type === "mobile" ? phoneApps.find(({ key }) => key === saved.key) : undefined;
    return app?.deepLink ? { name: app.shortName, link: app.deepLink } : null;
  } catch {
    return null;
  }
}
