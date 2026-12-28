// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { WalletConnectCommunicationClient } from "@ecadlabs/beacon-transport-walletconnect";
import { getiOSList } from "@ecadlabs/beacon-ui";
import { appConnected, hideMissingApps, mendSavedConnections, selectedApp } from "@/lib/client/phone-wallets";

// Beacon's connect window offers Kukai's app on every phone, from this list. Kukai has an iPhone app and none for Android.
// And its saved connection to the app, as Hussain's iPhone met it: after a reload no purchase reached Kukai.

const ANDROID = "Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1";
const keys = (apps: { key: string }[]) => apps.map(({ key }) => key);

describe("the apps the connect window offers on a phone", () => {
  test("Beacon still lists Kukai's app under this name, in the list the window itself reads", () => {
    expect(keys(getiOSList())).toContain("kukai_ios");
    expect(getiOSList()).toBe(getiOSList());
  });

  test("Kukai's app is offered on an iPhone and a computer, and on Android its website opens instead", () => {
    const all = keys(getiOSList());
    for (const userAgent of [IPHONE, "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15"]) {
      const apps = [...getiOSList()];
      hideMissingApps(apps, userAgent);
      expect(keys(apps)).toEqual(all);
    }
    const apps = [...getiOSList()];
    hideMissingApps(apps, ANDROID);
    expect(keys(apps)).toEqual(all.filter((key) => key !== "kukai_ios"));
    hideMissingApps(apps, ANDROID); // connecting again changes nothing more
    expect(apps).toHaveLength(all.length - 1);
  });
});

describe("a saved connection to a wallet app, when the page opens again", () => {
  const NOW = Date.parse("2026-12-28T09:00:00Z");
  const inDays = (days: number) => ({ expiry: NOW / 1000 + days * 86_400 });
  type Client = { isSessionValid: (saved: object) => Promise<boolean>; start: (anew: boolean, generation: number) => Promise<unknown> };

  /** Beacon's client on a page that holds these connections, with nothing behind it: touching anything else would throw. */
  const clientWith = (...saved: object[]) =>
    Object.assign(Object.create(WalletConnectCommunicationClient.prototype) as Client, { getSignClient: async () => ({ session: { getAll: () => saved } }) });

  beforeEach(() => void vi.spyOn(Date, "now").mockReturnValue(NOW));

  test("Beacon's client still does it in these methods, which the correction replaces", () => {
    const methods = WalletConnectCommunicationClient.prototype as unknown as Record<string, unknown>;
    for (const name of ["isSessionValid", "start", "getSignClient"]) expect(typeof methods[name], name).toBe("function");
  });

  test("it stays until it runs out, without asking an app that may be asleep", async () => {
    mendSavedConnections(WalletConnectCommunicationClient);
    expect(await clientWith().isSessionValid(inDays(6))).toBe(true);
    expect(await clientWith().isSessionValid(inDays(-1))).toBe(false);
  });

  test("with none to bring back, nothing is started until the person connects", async () => {
    mendSavedConnections(WalletConnectCommunicationClient);
    expect(await clientWith().start(false, 0)).toBeUndefined();
    expect(await clientWith(inDays(-1)).start(false, 0)).toBeUndefined();
  });

  test("a saved one is brought back, and connecting anew always starts, however often the page asks for the correction", async () => {
    const started: unknown[][] = [];
    class Library {
      saved = [inDays(6)];
      looks = 0;
      getSignClient = async () => {
        this.looks += 1;
        return { session: { getAll: () => this.saved } };
      };
      async isSessionValid() {
        return false;
      }
      async start(...args: unknown[]) {
        started.push(args);
        return "started";
      }
    }
    mendSavedConnections(Library);
    mendSavedConnections(Library);
    const library = new Library() as unknown as Client & { saved: object[]; looks: number };
    expect(await library.start(false, 3)).toBe("started");
    library.saved = [];
    expect(await library.start(true, 4)).toBe("started");
    expect(started).toEqual([[false, 3], [true, 4]]);
    expect(library.looks).toBe(1);
  });

  test("the library is asked whether it still holds one; another tab of a computer counts on the first", () => {
    const holding = (session: unknown) => ({ instance: { currentSession: () => session } });
    expect(appConnected(holding({ topic: "a" }), "CONNECTED")).toBe(true);
    expect(appConnected(holding(undefined), "CONNECTED")).toBe(false);
    expect(appConnected({}, "NOT_CONNECTED")).toBe(false);
    expect(appConnected(holding(undefined), "SECONDARY_TAB_CONNECTED")).toBe(true);
  });
});

describe("the wallet app a person connected with on this phone", () => {
  const choose = (value: unknown) => window.localStorage.setItem("beacon:last-selected-wallet", typeof value === "string" ? value : JSON.stringify(value));
  beforeEach(() => window.localStorage.clear());

  test("is named with the link that opens it", () => {
    choose({ key: "kukai_ios", name: "Kukai Wallet", type: "mobile" });
    expect(selectedApp(getiOSList(), IPHONE)).toEqual({ name: "Kukai", link: "kukai://" });
  });

  test("is none on a computer, for a wallet in the browser, or when nothing readable was kept", () => {
    choose({ key: "kukai_ios", type: "mobile" });
    expect(selectedApp(getiOSList(), "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15")).toBeNull();
    for (const kept of [{ key: "kukai_web", type: "web" }, { key: "kukai_ios", type: "web" }, { key: "no_such_app", type: "mobile" }, "{broken", "null"]) {
      choose(kept);
      expect(selectedApp(getiOSList(), IPHONE), JSON.stringify(kept)).toBeNull();
    }
    window.localStorage.clear();
    expect(selectedApp(getiOSList(), IPHONE)).toBeNull();
  });
});
