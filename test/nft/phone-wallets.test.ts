// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { getiOSList } from "@ecadlabs/beacon-ui";
import { hideMissingApps } from "@/lib/client/tezos-wallet";

// Beacon's connect window offers Kukai's app on every phone, from this list. Kukai has an iPhone app and none for Android.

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
