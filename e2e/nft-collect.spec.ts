import { expect, test, type Page, type Request } from "@playwright/test";
import { ObjectId } from "mongodb";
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
// The collection the site reads (lib/nft/tezos-contracts.ts): Shadownet v4.
const COLLECTION = "KT1G7ND8UzBnK1Wiz19p2EJjnxQZEWQaUTbq";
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
  expect(wallet).toEqual([]);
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
