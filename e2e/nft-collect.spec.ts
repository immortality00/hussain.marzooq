import { expect, test, type Page, type Request } from "@playwright/test";
import { ObjectId } from "mongodb";
import { E2E } from "./fixtures";
import { e2eDb } from "./security-db";

// The NFT window's Buy panel for an artwork minted here (NFT3c), on the test setup where buying is open. A
// wallet can't be driven from a test: these check the panel the chain's facts draw, that a sale is re-read
// before anything else, and that no wallet code or wallet host is touched until Buy is pressed.

const ID = new ObjectId("64b0000000000000000c0113");
const NAME = "e2e-minted-edition";
const TITLE = "E2E Minted Edition";
// A token that isn't on the chain: the background re-read finds no edition and leaves these facts alone.
const TOKEN_ID = 9999;
const COLLECTION = "KT19Dsj3JFbFcAujxgmLSiTuT2TxH7WHqyJx";
const READ_AT = "2026-11-30T12:00:00.000Z";

const edition = { cap: 10, minted: 2, mintEnd: null, floorMutez: 1_000_000, retired: false, historyCount: 0, commercialFloorMutez: null, commercial: false };
const sale = (priceMutez: number) => ({ priceMutez, start: "2026-11-30T10:00:00.000Z", end: null, maxPerBuy: 3, paused: false });

test.beforeAll(async () => {
  const db = await e2eDb();
  await db.collection("media").deleteOne({ _id: ID });
  await db.collection("media").insertOne({
    _id: ID,
    title: TITLE,
    slug: NAME,
    categories: ["nft"],
    isPublic: true,
    type: "image",
    secureUrl: `https://res.cloudinary.com/${E2E.cloudName}/image/upload/v1700000000/hm_visuals/media/nfts/e2e-minted.jpg`,
    createdAt: new Date("2020-01-01T00:00:00Z"),
    updatedAt: new Date("2020-01-01T00:00:00Z"),
    mint: { royaltyPercent: 10, licenceVersion: "2.0", floorMutez: 1_000_000 },
    nft: {
      currency: "XTZ",
      editionType: "limited",
      status: "available",
      price: 2.5,
      editionsTotal: 10,
      editionsRemaining: 8,
      openUntil: null,
      marketplaceUrl: null,
      onchain: { network: "shadownet", contract: COLLECTION, tokenId: TOKEN_ID, metadataUri: "ipfs://bafkreie2emintededition" },
      chain: {
        state: "available",
        retired: false,
        minted: 2,
        commercial: false,
        holders: 2,
        readAt: READ_AT,
        facts: { edition, sale: sale(2_500_000), commercialPriceMutez: null, salesPaused: false },
      },
    },
  });
});

test.afterAll(async () => {
  await (await e2eDb()).collection("media").deleteOne({ _id: ID });
});

const WALLET_HOSTS = /octez\.io|teztnets\.com|walletconnect\.(org|com)/;

function walletRequests(page: Page) {
  const seen: string[] = [];
  page.on("request", (request: Request) => {
    if (WALLET_HOSTS.test(request.url())) seen.push(request.url());
  });
  return seen;
}

/** The artwork as the listing route answers it, with the sale at `priceMutez`. */
function listed(priceMutez: number) {
  return {
    ok: true,
    state: "read",
    item: {
      id: String(ID),
      title: TITLE,
      description: null,
      location: null,
      event: null,
      year: null,
      tags: [],
      people: [],
      categories: ["nft"],
      appearances: [],
      mediaUrl: null,
      mediaType: "image",
      href: `/nft/${NAME}`,
      nft: { price: priceMutez / 1e6, currency: "XTZ", editionType: "limited", editionsTotal: 10, editionsRemaining: 8, openUntil: null, status: "available", marketplaceUrl: null },
      token: {
        network: "Tezos · Shadownet",
        contract: COLLECTION,
        contractUrl: "",
        tokenId: TOKEN_ID,
        tokenUrl: "",
        objktUrl: "",
        metadataUrl: null,
        licenceName: null,
        licenceUrl: null,
        royaltyPercent: 10,
        commercialRights: null,
        free: false,
        state: "available",
        history: [],
        collectHere: true,
        facts: { edition, sale: sale(priceMutez), commercialPriceMutez: null, salesPaused: false },
        readAt: new Date().toISOString(),
        priceMutez,
        holders: 2,
        resale: null,
      },
    },
  };
}

const buyWindow = (page: Page) => page.getByRole("dialog", { name: TITLE });
const priceBox = (page: Page) => buyWindow(page).getByText("Price", { exact: true }).locator("..");

test("the panel draws the chain's terms: price, copies up to the listing's limit, the total", async ({ page }) => {
  const wallet = walletRequests(page);
  await page.goto(`/nft/${NAME}`);
  const dialog = buyWindow(page);
  await expect(dialog).toBeVisible();
  await expect(priceBox(page)).toContainText(/Price\s*2\.5/);
  await expect(dialog.getByText("2 of 10 collected")).toBeVisible();
  await expect(dialog.getByText("2 owners")).toBeVisible();

  const more = dialog.getByRole("button", { name: "One copy more" });
  await more.click();
  await more.click();
  await expect(more).toBeDisabled();
  await expect(dialog.getByText("Total")).toBeVisible();
  await expect(dialog.getByText(/^7\.5/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Buy", exact: true })).toBeEnabled();
  await expect(dialog.getByRole("link", { name: "Inquire" })).toBeVisible();

  // Nothing from the wallet loads with the page.
  await page.waitForTimeout(1500);
  expect(wallet).toEqual([]);
});

test("Buy re-reads the sale first, its progress on screen meanwhile: a price that moved is said, and nothing reaches a wallet", async ({ page }) => {
  const wallet = walletRequests(page);
  const asked: string[] = [];
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/api/nft/*/listing", async (route) => {
    asked.push(route.request().postData() ?? "");
    await held;
    await route.fulfill({ json: listed(3_000_000) });
  });
  await page.goto(`/nft/${NAME}`);
  const dialog = buyWindow(page);
  await dialog.getByRole("button", { name: "Buy", exact: true }).click();
  // While the chain is read, the panel is the progress view: the step in words, its place, a line under it.
  await expect(dialog.getByRole("status").filter({ hasText: "Checking the sale…" })).toBeVisible();
  await expect(dialog.getByText("01 / 03")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Buy", exact: true })).toHaveCount(0);
  answer();
  await expect(dialog.getByText("The price is now 3 XTZ.")).toBeVisible();
  expect(asked).toEqual(["{}"]);
  // The window now shows the chain's price.
  await expect(priceBox(page)).toContainText(/Price\s*3(?![.\d])/);
  expect(wallet).toEqual([]);
});

test("the window reads the artwork's history and its collectors' listings from the chain", async ({ page }) => {
  await page.route("**/api/nft/*/activity", (route) =>
    route.fulfill({
      json: {
        ok: true,
        history: [
          { event: "collected", who: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", other: null, priceMutez: 5_000_000, quantity: 2, commercial: false, marketplace: null, at: "2026-12-01T14:05:06Z", hash: "ooX8kWaYXsvd3YUnS78fswHEhDLGcC3UJaMRrDUVSEXrFmK7ovx" },
          { event: "listed", who: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP", other: null, priceMutez: 2_500_000, quantity: null, commercial: false, marketplace: null, at: "2026-12-01T13:57:54Z", hash: "opPAMPvmkxyobLKiPT53K6u1RLYcQapjHD2ATU8Q3Zn9J63QQhh" },
        ],
        resale: [{ seller: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", priceMutez: 9_000_000, editions: 1, marketplace: "objktcom" }],
      },
    })
  );
  await page.goto(`/nft/${NAME}`);
  const dialog = buyWindow(page);
  await expect(dialog.getByText("Collected ×2")).toBeVisible();
  await expect(dialog.getByText("Hussain Marzooq")).toBeVisible();
  await expect(dialog.getByText("From collectors")).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Buy on objkt" })).toHaveAttribute("href", /objkt\.com\/tokens\//);
});

test("a wallet connected earlier: the artworks it holds say so, on the card and in the window; Disconnect forgets it", async ({ page }) => {
  const wallet = walletRequests(page);
  await page.addInitScript(() => window.localStorage.setItem("hm.nft.wallet", "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq"));
  await page.route("**/api/nft/holdings", (route) => route.fulfill({ json: { ok: true, owned: { [String(TOKEN_ID)]: 3 } } }));
  // The artwork's own page renders on request, with the collection behind its window. /nft itself is made at build
  // time (revalidate 300), from the seeded database — this test's artwork is inserted after the build, so it isn't
  // there on a production server (CI), only on `next dev`.
  await page.goto(`/nft/${NAME}`);
  const dialog = buyWindow(page);
  await expect(dialog.getByText("You own 3 editions")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("You own 3", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Disconnect wallet" }).click();
  await expect(page.getByText("You own 3", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Connect wallet" })).toBeVisible();
  // Reading the address kept in the browser loads no wallet code.
  expect(wallet).toEqual([]);
});
