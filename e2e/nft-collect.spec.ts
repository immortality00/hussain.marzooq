import { expect, test, type Page, type Request } from "@playwright/test";
import { ObjectId } from "mongodb";
import { contractsOn } from "../lib/nft/tezos-contracts";
import { E2E } from "./fixtures";
import { e2eDb } from "./security-db";

// The NFT window's Buy panel for an artwork minted here (NFT3c), on the test setup where buying is open. A
// wallet can't be driven from a test: these check the panel the chain's facts draw, that a sale (or a collector's
// listing, NFT3h) is re-read before anything else, and that no wallet code or wallet host is touched until Buy is pressed.

const ID = new ObjectId("64b0000000000000000c0113");
const NAME = "e2e-minted-edition";
const TITLE = "E2E Minted Edition";
// A token that isn't on the chain: the background re-read finds no edition and leaves these facts alone.
const TOKEN_ID = 9999;
// The collection the test site reads: always the test network's, whatever the live site runs on.
const COLLECTION = contractsOn("shadownet").collection;
const READ_AT = "2026-11-30T12:00:00.000Z";

// v4: the 10 copies exist from registration; 2 have sold.
const edition = { cap: 10, minted: 10, sold: 2, closed: false, mintEnd: null, floorMutez: 1_000_000, retired: false, historyCount: 0, commercialFloorMutez: null, commercial: false };
const sale = (priceMutez: number) => ({ priceMutez, start: "2026-11-30T10:00:00.000Z", end: null, maxPerWallet: 3, paused: false });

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
        closed: false,
        sold: 2,
        commercial: false,
        holders: 2,
        readAt: READ_AT,
        facts: { edition, sale: sale(2_500_000), commercialPriceMutez: null, salesPaused: false },
      },
    },
  });
});

// A 1/1 offering its commercial rights, for the cart's rights choice (NFT3g).
const SINGLE_ID = new ObjectId("64b0000000000000000c0114");
const SINGLE_NAME = "e2e-minted-single";
const SINGLE_TITLE = "E2E Minted Single";
const singleEdition = { ...edition, cap: 1, minted: 1, sold: 0, commercialFloorMutez: 1_000_000 };

test.beforeAll(async () => {
  const db = await e2eDb();
  const base = await db.collection("media").findOne({ _id: ID });
  await db.collection("media").deleteOne({ _id: SINGLE_ID });
  await db.collection("media").insertOne({
    ...base,
    _id: SINGLE_ID,
    title: SINGLE_TITLE,
    slug: SINGLE_NAME,
    nft: {
      ...base!.nft,
      editionType: "1/1",
      editionsTotal: 1,
      editionsRemaining: 1,
      onchain: { network: "shadownet", contract: COLLECTION, tokenId: TOKEN_ID - 1, metadataUri: "ipfs://bafkreie2emintedsingle" },
      chain: {
        ...base!.nft.chain,
        sold: 0,
        holders: 0,
        facts: { edition: singleEdition, sale: { ...sale(3_000_000), maxPerWallet: 1 }, commercialPriceMutez: 5_000_000, salesPaused: false },
      },
    },
  });
});

// A 1/1 sold out, with a collector's listing of it (NFT3h Gate 2: "Sold / Available in secondary").
const SOLD_ID = new ObjectId("64b0000000000000000c0115");
const SOLD_NAME = "e2e-minted-sold";
const SOLD_TITLE = "E2E Minted Sold";

test.beforeAll(async () => {
  const db = await e2eDb();
  const base = await db.collection("media").findOne({ _id: ID });
  await db.collection("media").deleteOne({ _id: SOLD_ID });
  await db.collection("media").insertOne({
    ...base,
    _id: SOLD_ID,
    title: SOLD_TITLE,
    slug: SOLD_NAME,
    nft: {
      ...base!.nft,
      editionType: "1/1",
      status: "sold",
      price: null,
      editionsTotal: 1,
      editionsRemaining: 0,
      onchain: { network: "shadownet", contract: COLLECTION, tokenId: TOKEN_ID - 2, metadataUri: "ipfs://bafkreie2emintedsold" },
      chain: {
        ...base!.nft.chain,
        state: "sold-out",
        sold: 1,
        holders: 1,
        facts: { edition: { ...edition, cap: 1, minted: 1, sold: 1 }, sale: { ...sale(3_000_000), maxPerWallet: 1 }, commercialPriceMutez: null, salesPaused: false },
      },
      resale: {
        lowestMutez: 7_000_000,
        listings: 1,
        editions: 1,
        offers: [{ seller: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", priceMutez: 7_000_000, editions: 1, marketplace: "objktcom", ask: 291 }],
      },
    },
  });
});

test.afterAll(async () => {
  await (await e2eDb()).collection("media").deleteMany({ _id: { $in: [ID, SINGLE_ID, SOLD_ID] } });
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
        marketOffers: [],
      },
    },
  };
}

/** The sold-out artwork as the site holds it once its collector's listing has gone, read just now. */
function soldWithoutListing() {
  const { item } = listed(3_000_000);
  return {
    ...item,
    id: String(SOLD_ID),
    title: SOLD_TITLE,
    href: `/nft/${SOLD_NAME}`,
    nft: { ...item.nft, price: null, editionType: "1/1", editionsTotal: 1, editionsRemaining: 0, status: "sold" },
    token: {
      ...item.token,
      tokenId: TOKEN_ID - 2,
      state: "sold-out",
      facts: { edition: { ...edition, cap: 1, minted: 1, sold: 1 }, sale: { ...sale(3_000_000), maxPerWallet: 1 }, commercialPriceMutez: null, salesPaused: false },
      priceMutez: null,
      holders: 1,
      resale: null,
    },
  };
}

const buyWindow = (page: Page) => page.getByRole("dialog", { name: TITLE });
const priceBox = (page: Page) => buyWindow(page).getByText("Price", { exact: true }).locator("..");

test("the panel draws the chain's terms: price, copies up to the limit per wallet, the total", async ({ page }) => {
  const wallet = walletRequests(page);
  await page.goto(`/nft/${NAME}`);
  const dialog = buyWindow(page);
  await expect(dialog).toBeVisible();
  await expect(priceBox(page)).toContainText(/Price\s*2\.5/);
  await expect(dialog.getByText("2 of 10 collected")).toBeVisible();
  await expect(dialog.getByText("2 owners")).toBeVisible();
  // No wallet known: the listing's limit itself.
  await expect(dialog.getByText("Up to 3 per wallet.")).toBeVisible();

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
  await expect(dialog.getByText("In secondary", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Buy on objkt" })).toHaveAttribute("href", /objkt\.com\/tokens\//);
});

test("a collector's listing on objkt is bought from its row: re-read from the chain first, its progress in the footer; a change or a refusal is said, and nothing reaches a wallet", async ({ page }) => {
  const wallet = walletRequests(page);
  const asked: string[] = [];
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/api/nft/*/activity", (route) =>
    route.fulfill({
      json: {
        ok: true,
        history: [],
        resale: [
          { seller: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", priceMutez: 9_000_000, editions: 2, marketplace: "objktcom", ask: 289 },
          { seller: "tz1cFy3ZUB4GKdmhTHTW9w2Z4HyNtcWKkJwb", priceMutez: 12_000_000, editions: 1, marketplace: "teia" },
        ],
      },
    })
  );
  // First the listing is gone; then it holds one copy fewer than chosen.
  const answers = [
    { status: 409, json: { ok: false, error: "This listing has sold or been taken down." } },
    { status: 200, json: { ok: true, ask: { id: 289, tokenId: TOKEN_ID, seller: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", priceMutez: 9_000_000, editions: 1 } } },
  ];
  await page.route("**/api/nft/*/resale", async (route) => {
    asked.push(route.request().postData() ?? "");
    await held;
    await route.fulfill(answers.shift()!);
  });
  await page.goto(`/nft/${NAME}`);
  const dialog = buyWindow(page);
  const objkt = dialog.getByRole("listitem").filter({ hasText: "2 copies" });
  // Any other marketplace keeps its link.
  await expect(dialog.getByRole("link", { name: "Buy on Teia" })).toBeVisible();
  await objkt.getByRole("button", { name: "One copy more" }).click();
  await objkt.getByRole("button", { name: "Buy", exact: true }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Checking the listing…" })).toBeVisible();
  await expect(objkt.getByRole("button", { name: "Buy", exact: true })).toBeDisabled();
  answer();
  await expect(dialog.getByText("Not bought: This listing has sold or been taken down.")).toBeVisible();

  await objkt.getByRole("button", { name: "Buy", exact: true }).click();
  await expect(dialog.getByText("Only 1 copy is left in this listing.")).toBeVisible();
  expect(asked).toEqual(['{"ask":289}', '{"ask":289}']);
  expect(wallet).toEqual([]);
});

test("sold out with a collector's listing: Sold, Available in secondary, on the card and the window; the footer offers the listing", async ({ page }) => {
  const wallet = walletRequests(page);
  await page.route("**/api/nft/*/activity", (route) =>
    route.fulfill({
      json: { ok: true, history: [], resale: [{ seller: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", priceMutez: 7_000_000, editions: 1, marketplace: "objktcom", ask: 291 }] },
    })
  );
  await page.route("**/api/nft/*/resale", (route) => route.fulfill({ status: 409, json: { ok: false, error: "This listing has sold or been taken down." } }));
  await page.goto(`/nft/${SOLD_NAME}`);
  const dialog = page.getByRole("dialog", { name: SOLD_TITLE });
  // The badge on the artwork, and the price: the listing's.
  await expect(dialog.getByText("Available in secondary").first()).toBeVisible();
  await expect(dialog.getByText("Sold", { exact: true }).first()).toBeVisible();
  await expect(dialog.getByText("(on secondary)").first()).toBeVisible();
  // The footer: Sold out, then the listing with its own Buy, before Inquire.
  await expect(dialog.getByText("Sold out.")).toBeVisible();
  const buys = dialog.getByRole("button", { name: "Buy", exact: true });
  await expect(buys).toHaveCount(2);
  await buys.first().click();
  await expect(dialog.getByText("Not bought: This listing has sold or been taken down.")).toBeVisible();
  expect(wallet).toEqual([]);

  // Behind the window, the card's stamp says it too.
  await dialog.getByRole("button", { name: "Close" }).click();
  const card = page.getByRole("button", { name: `View ${SOLD_TITLE}` });
  await expect(card.getByText("Available in secondary").first()).toBeVisible();
});

test("sold out: the window offers the kept listing before it reads the chain, and the flipped card's Buy opens the listing's own pop-up", async ({ page }) => {
  const wallet = walletRequests(page);
  const asked: string[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  // The window's chain read is held: everything below comes from what the page kept.
  await page.route("**/api/nft/*/activity", async (route) => {
    await held;
    await route.fulfill({ json: { ok: true, history: [], resale: [] } });
  });
  // The refusal carries the artwork as the site now holds it: no collector's listing any more.
  await page.route("**/api/nft/*/resale", (route) => {
    asked.push(route.request().postData() ?? "");
    return route.fulfill({ status: 409, json: { ok: false, error: "This listing has sold or been taken down.", item: soldWithoutListing() } });
  });
  await page.goto(`/nft/${SOLD_NAME}`);
  const dialog = page.getByRole("dialog", { name: SOLD_TITLE });
  await expect(dialog.getByText("(on secondary)").first()).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Buy", exact: true }).first()).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  // The flipped card: Buy opens the cheapest listing in its own pop-up, shaped like the cart, and nothing is read yet.
  const card = page.locator("article").filter({ has: page.getByRole("button", { name: `View ${SOLD_TITLE}` }) });
  await card.hover();
  await card.getByRole("button", { name: "Buy", exact: true, includeHidden: true }).click();
  const offer = page.getByRole("dialog", { name: "In secondary" });
  await expect(offer.getByRole("link", { name: SOLD_TITLE })).toHaveAttribute("href", `/nft/${SOLD_NAME}`);
  await expect(offer.getByText("Total")).toBeVisible();
  // objkt's fee and the storage of a wallet's first copy: 0.0025 + 0.01675 tez, rounded up.
  await expect(offer.getByText(/^about 0\.020/)).toBeVisible();
  await expect(offer.getByRole("button", { name: "Close" })).toBeFocused();
  expect(asked).toEqual([]);
  // Its Buy reads the listing again from the chain, and how that went shows in the same pop-up; the window stays shut.
  await offer.getByRole("button", { name: "Buy", exact: true }).click();
  await expect(offer.getByText("Not bought: This listing has sold or been taken down.")).toBeVisible();
  expect(asked).toEqual(['{"ask":291}']);
  await expect(dialog).toHaveCount(0);
  // The card behind takes the artwork the refusal came with: the listing that sold is gone from it at once.
  await expect(card.getByText("Available in secondary")).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Buy", exact: true, includeHidden: true })).toHaveCount(0);
  expect(wallet).toEqual([]);
  release();
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("a wallet connected earlier: what it holds and what it may still collect, on the card and in the window; Disconnect forgets it", async ({ page }) => {
  const wallet = walletRequests(page);
  await page.addInitScript(() => window.localStorage.setItem("hm.nft.wallet", "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq"));
  // It holds 3 (one was sent to it) and bought 2: the limit counts what it bought.
  await page.route("**/api/nft/holdings", (route) =>
    route.fulfill({ json: { ok: true, owned: { [String(TOKEN_ID)]: 3 }, bought: { [String(TOKEN_ID)]: 2 } } })
  );
  // The artwork's own page renders on request, with the collection behind its window. /nft itself is made at build
  // time (revalidate 300), from the seeded database — this test's artwork is inserted after the build, so it isn't
  // there on a production server (CI), only on `next dev`.
  await page.goto(`/nft/${NAME}`);
  const dialog = buyWindow(page);
  await expect(dialog.getByText("You own 3 editions")).toBeVisible();
  await expect(dialog.getByText("You can collect 1 more.")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("You own 3", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Disconnect wallet" }).click();
  await expect(page.getByText("You own 3", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Connect wallet" })).toBeVisible();
  // Reading the address kept in the browser loads no wallet code.
  expect(wallet).toEqual([]);
});

const cartWindow = (page: Page) => page.getByRole("dialog", { name: "Cart" });

test("Add to cart in the window: the cart opens with it, its total and the network costs, kept in this browser only", async ({ page }) => {
  const wallet = walletRequests(page);
  await page.goto(`/nft/${NAME}`);
  const dialog = buyWindow(page);
  await dialog.getByRole("button", { name: "Add to cart" }).click();
  // In the cart: a note under the button (which stays), and its View cart opens the cart once the window has closed.
  await expect(dialog.getByRole("status").filter({ hasText: "In cart: 1 copy." })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Add to cart" })).toBeEnabled();
  await dialog.getByRole("button", { name: "View cart" }).click();
  await expect(dialog).toHaveCount(0);
  const cart = cartWindow(page);
  await expect(cart.getByRole("link", { name: TITLE })).toHaveAttribute("href", `/nft/${NAME}`);
  await expect(cart.getByText("Total")).toBeVisible();
  // One purchase's fee, the storage of a wallet's first copy of it and of its count on the sale contract:
  // 0.002 + 2 × 0.01675 tez, rounded up.
  await expect(cart.getByText(/^about 0\.036/)).toBeVisible();
  // The two choices side by side: Buy, or Add more.
  await expect(cart.getByRole("button", { name: "Buy", exact: true })).toBeEnabled();
  await expect(cart.getByRole("button", { name: "Add more" })).toBeEnabled();
  await expect(cart.getByRole("button", { name: "Close" })).toBeFocused();

  const stored = await page.evaluate(() => Object.entries(window.localStorage).filter(([key]) => key.startsWith("hm.nft.cart.")));
  expect(stored).toHaveLength(1);
  expect(JSON.parse(stored[0][1])).toEqual([{ id: String(ID), quantity: 1, commercial: false }]);

  // Add more closes the cart on the collection; the cart keeps what it holds.
  await cart.getByRole("button", { name: "Add more" }).click();
  await expect(cart).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cart, 1 artwork" })).toBeVisible();
  // With a mouse the flipped card has the buttons: no bag on its face.
  await expect(page.getByRole("button", { name: `Add ${TITLE} to the cart` })).toBeHidden();
  expect(wallet).toEqual([]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test("the bag on a card adds copies without opening the artwork, up to the wallet's limit", async ({ page }) => {
    const wallet = walletRequests(page);
    await page.goto(`/nft/${NAME}`);
    await buyWindow(page).getByRole("button", { name: "Close" }).tap();
    await expect(buyWindow(page)).toHaveCount(0);
    const bag = page.getByRole("button", { name: `Add ${TITLE} to the cart` });
    for (const held of ["1 copy", "2 copies", "3 copies"]) {
      await bag.tap();
      await expect(page.getByRole("status").filter({ hasText: `In cart: ${held}.` })).toHaveCount(1);
    }
    await expect(bag).toBeDisabled();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Cart, 1 artwork" })).toBeVisible();
    expect(wallet).toEqual([]);
  });

  test("every button of the artwork's window is in sight, on a small phone and a phone held sideways", async ({ page }) => {
    await page.goto(`/nft/${NAME}`);
    const dialog = buyWindow(page);
    for (const size of [{ width: 375, height: 553 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(size);
      for (const name of ["Close", "Buy", "Add to cart", "Make an offer"]) {
        await expect(dialog.getByRole("button", { name, exact: true }), `${name} at ${size.width}`).toBeInViewport({ ratio: 1 });
      }
      await expect(dialog.getByRole("link", { name: "Inquire" }), `Inquire at ${size.width}`).toBeInViewport({ ratio: 1 });
    }
  });
});

test("checkout re-reads every listing first: a price that moved is marked on its artwork, and nothing reaches a wallet", async ({ page }) => {
  const wallet = walletRequests(page);
  const asked: string[] = [];
  await page.addInitScript(
    ([key, id]) => window.localStorage.setItem(key, JSON.stringify([{ id, quantity: 2, commercial: false }])),
    [`hm.nft.cart.${COLLECTION}`, String(ID)]
  );
  await page.route("**/api/nft/cart", async (route) => {
    asked.push(route.request().postData() ?? "");
    await route.fulfill({ json: { ok: true, state: "read", items: [listed(3_000_000).item], missing: [] } });
  });
  await page.goto(`/nft/${NAME}`);
  await buyWindow(page).getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Cart, 1 artwork" }).click();
  const cart = cartWindow(page);
  await expect(cart.getByText(/× 2/)).toBeVisible();
  await cart.getByRole("button", { name: "Buy", exact: true }).click();
  await expect(cart.getByText("The price is now 3 XTZ.")).toBeVisible();
  await expect(cart.getByText("Some artworks changed since you added them. Check them, then buy again.")).toBeVisible();
  expect(asked).toEqual([JSON.stringify({ ids: [String(ID)] })]);
  // The new price is what the cart now shows, and Remove empties it.
  await expect(cart.getByText(/^6(?![.\d])/)).toBeVisible();
  await cart.getByRole("button", { name: `Remove “${TITLE}”` }).click();
  await expect(cart.getByText("Your cart is empty.")).toBeVisible();
  expect(wallet).toEqual([]);
});

test("in the cart, more copies are added from the window, up to what one purchase may take", async ({ page }) => {
  await page.goto(`/nft/${NAME}`);
  const dialog = buyWindow(page);
  const add = dialog.getByRole("button", { name: "Add to cart" });
  await add.click();
  await expect(dialog.getByText("In cart: 1 copy.")).toBeVisible();
  await dialog.getByRole("button", { name: "One copy more" }).click();
  await add.click();
  // 1 + 2, the listing's limit of 3: nothing more fits.
  await expect(dialog.getByText("In cart: 3 copies.")).toBeVisible();
  await expect(add).toBeDisabled();
});

test("a 1/1's commercial rights are one choice in the window and the cart; removing it from the cart clears the window", async ({ page }) => {
  const singleWindow = page.getByRole("dialog", { name: SINGLE_TITLE });
  const rights = (scope: ReturnType<Page["getByRole"]>) => scope.getByRole("checkbox", { name: /With commercial rights/ });
  await page.goto(`/nft/${SINGLE_NAME}`);
  await rights(singleWindow).check();
  await singleWindow.getByRole("button", { name: "Add to cart" }).click();
  await expect(singleWindow.getByText("In cart, with its commercial rights.")).toBeVisible();
  await expect(singleWindow.getByRole("button", { name: "Add to cart" })).toBeDisabled();

  // Unticked in the cart: the window shows it unticked too.
  await singleWindow.getByRole("button", { name: "View cart" }).click();
  const cart = cartWindow(page);
  await rights(cart).uncheck();
  await cart.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: `View ${SINGLE_TITLE}` }).click();
  await expect(rights(singleWindow)).not.toBeChecked();
  await expect(singleWindow.getByText("In cart.")).toBeVisible();

  // Ticked in the window: the cart has it.
  await rights(singleWindow).check();
  await singleWindow.getByRole("button", { name: "View cart" }).click();
  await expect(rights(cart)).toBeChecked();

  // Removed from the cart: the window's note goes and Add to cart is open again.
  await cart.getByRole("button", { name: `Remove “${SINGLE_TITLE}”` }).click();
  await cart.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: `View ${SINGLE_TITLE}` }).click();
  await expect(singleWindow.getByText(/In cart/)).toHaveCount(0);
  await expect(singleWindow.getByRole("button", { name: "Add to cart" })).toBeEnabled();
});

// Offers (NFT3i). The offers contract is read by the server, so the window's reads are answered here.
const MAKER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const OTHER_MAKER = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";
const DAY = 86_400_000;
const from = (days: number) => new Date(Date.now() + days * DAY).toISOString();

type MarketOfferSeed = { id: number; maker: string; amountMutez: number; currency: "XTZ" | "oXTZ"; expiry: string | null; royalty: number; fee: number };
async function withOffers(
  page: Page,
  offers: { id: number; maker: string; amountMutez: number; expiry: string }[],
  royalty: number | null,
  owned: Record<string, number>,
  marketOffers: MarketOfferSeed[] = []
) {
  await page.addInitScript((address) => window.localStorage.setItem("hm.nft.wallet", address), MAKER);
  await page.route("**/api/nft/holdings", (route) => route.fulfill({ json: { ok: true, owned, bought: {} } }));
  await page.route("**/api/nft/*/activity", (route) => route.fulfill({ json: { ok: true, history: [], resale: [], offers, offersRoyalty: royalty, marketOffers } }));
}

test("an offer can be made on an artwork that isn't for sale: under its floor it is refused in words, and nothing reaches a wallet", async ({ page }) => {
  const wallet = walletRequests(page);
  await page.goto(`/nft/${SOLD_NAME}`);
  const dialog = page.getByRole("dialog", { name: SOLD_TITLE });
  await dialog.getByRole("button", { name: "Make an offer" }).click();
  const amount = dialog.getByLabel("Your offer, in tez");
  await expect(amount).toBeFocused();
  await expect(dialog.getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true");
  await amount.fill("0.5");
  await dialog.getByRole("button", { name: /^Offer/ }).click();
  await expect(dialog.getByRole("alert")).toHaveText("The lowest offer for this artwork is 1 XTZ.");
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await amount.fill("5");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog.getByRole("button", { name: "Make an offer" })).toBeVisible();
  expect(wallet).toEqual([]);
});

test("an artwork the site hasn't read from the chain yet can still be asked about", async ({ page }) => {
  const db = await e2eDb();
  const unread = { _id: new ObjectId("64b0000000000000000c0116"), slug: "e2e-minted-unread" };
  const base = await db.collection("media").findOne({ _id: ID });
  const nft = { ...base!.nft, status: "coming-soon", price: null, onchain: { ...base!.nft.onchain, tokenId: TOKEN_ID - 3 } };
  delete nft.chain;
  await db.collection("media").deleteOne({ _id: unread._id });
  await db.collection("media").insertOne({ ...base, ...unread, title: "E2E Minted Unread", nft });
  try {
    await page.goto(`/nft/${unread.slug}`);
    const popup = page.getByRole("dialog", { name: "E2E Minted Unread" });
    await expect(popup.getByRole("link", { name: "Inquire" })).toBeVisible();
    await expect(popup.getByRole("button", { name: "Make an offer" })).toHaveCount(0);
  } finally {
    await db.collection("media").deleteOne({ _id: unread._id });
  }
});

test("on a phone the offer form's buttons stay on screen, a refusal included", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/nft/${SOLD_NAME}`);
  const dialog = page.getByRole("dialog", { name: SOLD_TITLE });
  await dialog.getByRole("button", { name: "Make an offer" }).click();
  await dialog.getByLabel("Your offer, in tez").fill("0.5");
  await dialog.getByRole("button", { name: /^Offer/ }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Offer/ })).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeInViewport({ ratio: 1 });
});

test("the offers on an artwork, highest first: a maker takes their own back, open or expired, and nobody else's", async ({ page }) => {
  await withOffers(
    page,
    [
      { id: 3, maker: MAKER, amountMutez: 2_000_000, expiry: from(-1) },
      { id: 2, maker: OTHER_MAKER, amountMutez: 6_000_000, expiry: from(3) },
      { id: 1, maker: MAKER, amountMutez: 4_000_000, expiry: from(2) },
    ],
    1000,
    {}
  );
  await page.goto(`/nft/${NAME}`);
  const rows = buyWindow(page).getByRole("listitem").filter({ hasText: /Until|Expired/ });
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("6");
  await expect(rows.nth(0).getByRole("button")).toHaveCount(0);
  await expect(rows.nth(1).getByRole("button", { name: "Withdraw" })).toBeEnabled();
  await expect(rows.nth(2)).toContainText("Expired");
  await expect(rows.nth(2).getByRole("button", { name: "Get your tez back" })).toBeEnabled();
});

test("a holder sees what an offer pays them after the royalty before accepting; their own offer and an expired one aren't among them", async ({ page }) => {
  const wallet = walletRequests(page);
  await withOffers(
    page,
    [
      { id: 4, maker: OTHER_MAKER, amountMutez: 9_000_000, expiry: from(-1) },
      { id: 3, maker: MAKER, amountMutez: 8_000_000, expiry: from(2) },
      { id: 2, maker: OTHER_MAKER, amountMutez: 5_000_000, expiry: from(3) },
    ],
    1000,
    { [String(TOKEN_ID)]: 1 }
  );
  await page.goto(`/nft/${NAME}`);
  const dialog = buyWindow(page);
  await dialog.getByRole("button", { name: "Accept the offer" }).click();
  await expect(dialog.getByText("You receive").locator("..")).toContainText("4.5");
  await expect(dialog.getByText("Royalty to the artist").locator("..")).toContainText("0.5");
  await expect(dialog.getByRole("button", { name: "Accept offer" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog.getByRole("button", { name: "Send" })).toBeVisible();
  expect(wallet).toEqual([]);
});

test("with no royalty recorded for offers, a holder can't accept one yet", async ({ page }) => {
  await withOffers(page, [{ id: 2, maker: OTHER_MAKER, amountMutez: 5_000_000, expiry: from(3) }], null, { [String(TOKEN_ID)]: 1 });
  await page.goto(`/nft/${NAME}`);
  const dialog = buyWindow(page);
  await expect(dialog.getByRole("button", { name: "Send" })).toBeVisible();
  await expect(dialog.getByText(/^Until/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Accept/ })).toHaveCount(0);
});

test("the flipped card's Make an offer opens the offer's own pop-up, on an artwork for sale and one that isn't", async ({ page }) => {
  const wallet = walletRequests(page);
  await page.route("**/api/nft/*/activity", (route) => route.fulfill({ json: { ok: true, history: [], resale: [], offers: [], offersRoyalty: null, marketOffers: [] } }));
  for (const [name, title] of [[NAME, TITLE], [SOLD_NAME, SOLD_TITLE]] as const) {
    await page.goto(`/nft/${name}`);
    const popup = page.getByRole("dialog", { name: title });
    await popup.getByRole("button", { name: "Close" }).click();
    await expect(popup).toBeHidden();

    const card = page.locator("article").filter({ has: page.getByRole("button", { name: `View ${title}` }) });
    await card.hover();
    await card.getByRole("button", { name: "Make an offer", includeHidden: true }).click();
    const offer = page.getByRole("dialog", { name: "Make an offer" });
    await expect(offer.getByRole("link", { name: title })).toHaveAttribute("href", `/nft/${name}`);
    const amount = offer.getByLabel("Your offer, in tez");
    await expect(amount).toBeFocused();
    await amount.fill("0.5");
    await offer.getByRole("button", { name: /^Offer/ }).click();
    await expect(offer.getByRole("alert")).toHaveText("The lowest offer for this artwork is 1 XTZ.");
    await offer.getByRole("button", { name: "Close" }).click();
    await expect(offer).toHaveCount(0);
    await expect(popup).toHaveCount(0);
  }
  expect(wallet).toEqual([]);
});

// NFT3i Gate 2, round 2: what the site keeps of the chain shows at once, the important first, and a collector's offers
// are in one place.
// Each test names its own artwork: a build keeps an artwork's page after its first visit, so a second test at the same
// address would be served the first one's offers (`next dev` keeps none, and never shows it).
async function withKeptOffers(
  kept: { name: string; id: string },
  offers: { id: number; maker: string; amountMutez: number; expiry: string }[],
  run: (kept: { name: string; title: string; id: string }) => Promise<void>,
  marketOffers: MarketOfferSeed[] = []
) {
  const db = await e2eDb();
  const id = new ObjectId(kept.id);
  const base = await db.collection("media").findOne({ _id: SOLD_ID });
  await db.collection("media").deleteOne({ _id: id });
  const facts = { ...base!.nft.chain.facts, offers, offersRoyalty: 1000 };
  const nft = { ...base!.nft, resale: null, marketOffers, onchain: { ...base!.nft.onchain, tokenId: TOKEN_ID - 4 }, chain: { ...base!.nft.chain, facts } };
  await db.collection("media").insertOne({ ...base, _id: id, slug: kept.name, title: "E2E Minted Offered", description: "A test.", nft });
  try {
    await run({ ...kept, title: "E2E Minted Offered" });
  } finally {
    await db.collection("media").deleteOne({ _id: id });
  }
}

test("the window opens on what the site keeps, before the chain answers: price with its currency and edition, then offers, then the rest", async ({ page }) => {
  const artwork = { name: "e2e-minted-kept-window", id: "64b0000000000000000c0117" };
  await withKeptOffers(artwork, [{ id: 900_002, maker: OTHER_MAKER, amountMutez: 6_000_000, expiry: from(3) }], async ({ name, title, id }) => {
    // The chain never answers in this test.
    await page.route("**/api/nft/*/activity", () => undefined);
    const row = { event: "created", who: OTHER_MAKER, other: null, priceMutez: null, quantity: null, commercial: false, marketplace: null, at: "2026-12-20T10:00:00Z", hash: "ooKept" };
    await page.route("**/api/nft/histories", (route) => route.fulfill({ json: { histories: { [id]: [row] } } }));
    await page.goto(`/nft/${name}`);
    const dialog = page.getByRole("dialog", { name: title });
    await expect(dialog.getByText("– XTZ")).toBeVisible();
    await expect(dialog.getByText("Created", { exact: true })).toBeAttached();
    await expect(dialog.getByText("Currency", { exact: true })).toHaveCount(0);
    const top = async (heading: string) => (await dialog.getByText(heading, { exact: true }).first().boundingBox())!.y;
    const tops = [await top("Price"), await top("Offers"), await top("Description"), await top("Token"), await top("History")];
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    expect(await top("Edition")).toBeCloseTo(tops[0]!, 0);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });
});

test("a collector's offers are in one place: their own to take back, those on what they hold to accept", async ({ page }) => {
  const wallet = walletRequests(page);
  const offers = [
    { id: 900_004, maker: OTHER_MAKER, amountMutez: 5_000_000, expiry: from(3) },
    { id: 900_003, maker: MAKER, amountMutez: 2_000_000, expiry: from(-1) },
  ];
  const artwork = { name: "e2e-minted-kept-offers", id: "64b0000000000000000c0118" };
  await withKeptOffers(artwork, offers, async ({ name, title }) => {
    await withOffers(page, offers, 1000, { [String(TOKEN_ID - 4)]: 1 });
    await page.goto(`/nft/${name}`);
    await page.getByRole("dialog", { name: title }).getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: /^Offers, \d+$/ }).click();
    const sheet = page.getByRole("dialog", { name: "Offers" });
    // Only this artwork's lines: a test database can hold real test offers of the same wallet.
    const lines = sheet.getByRole("listitem").filter({ hasText: title });
    await expect(lines).toHaveCount(2);
    await expect(lines.getByRole("button", { name: "Get your tez back" })).toBeEnabled();
    await lines.getByRole("button", { name: "Accept", exact: true }).click();
    await expect(sheet.getByText("You receive").locator("..")).toContainText("4.5");
    await sheet.getByRole("button", { name: "Cancel" }).click();
    await expect(sheet.getByText("You receive")).toHaveCount(0);
    expect(wallet).toEqual([]);
  });
});

// Offers made on objkt (NFT3k), beside those made here.
test("a holder accepts an offer made on objkt: marked, what it pays after the royalty and objkt's fee; and the card's highest offer", async ({ page }) => {
  const wallet = walletRequests(page);
  const market = [
    { id: 119, maker: OTHER_MAKER, amountMutez: 5_000_000, currency: "oXTZ" as const, expiry: null, royalty: 1000, fee: 500 },
    { id: 120, maker: MAKER, amountMutez: 7_000_000, currency: "XTZ" as const, expiry: from(2), royalty: 1000, fee: 500 },
  ];
  const artwork = { name: "e2e-minted-objkt-offer", id: "64b0000000000000000c0119" };
  await withKeptOffers(artwork, [], async ({ name, title }) => {
    await withOffers(page, [], null, { [String(TOKEN_ID - 4)]: 1 }, market);
    await page.goto(`/nft/${name}`);
    const dialog = page.getByRole("dialog", { name: title });
    const rows = dialog.getByRole("listitem").filter({ hasText: /on objkt/ });
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).getByRole("link", { name: "Open on objkt" })).toBeVisible();
    await expect(rows.nth(1)).toContainText("5 oXTZ on objkt");
    await expect(rows.nth(1)).toContainText("No end");
    await expect(rows.getByRole("button")).toHaveCount(0);

    await dialog.getByRole("button", { name: "Accept the offer" }).click();
    await expect(dialog.getByText("You receive").locator("..")).toContainText("4.25 oXTZ");
    await expect(dialog.getByText("Royalty to the artist").locator("..")).toContainText("0.5 oXTZ");
    await expect(dialog.getByText("objkt's fee").locator("..")).toContainText("0.25 oXTZ");
    await expect(dialog.getByText("1 oXTZ is worth 1 XTZ")).toBeVisible();
    expect(wallet).toEqual([]);

    await dialog.getByRole("button", { name: "Cancel" }).click();
    await dialog.getByRole("button", { name: "Close" }).click();
    const card = page.locator("article").filter({ has: page.getByRole("button", { name: `View ${title}` }) });
    await card.hover();
    await expect(card.getByText("Highest offer").locator("..")).toContainText("7");
    await expect(card.getByText("Highest offer").locator("..")).toContainText("on objkt");
  }, market);
});
