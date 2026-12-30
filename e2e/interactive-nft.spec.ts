import { expect, test } from "@playwright/test";
import { Binary, ObjectId } from "mongodb";
import { contractsOn } from "../lib/nft/tezos-contracts";
import { E2E } from "./fixtures";
import { e2eDb } from "./security-db";

// An interactive artwork (SKY2): a page of its own code that plays over its cover in the NFT window and fills the screen on
// an address of its own. The page is a stranger to the site: it may draw and answer a press, and reach nothing else.

const ID = new ObjectId("64b0000000000000000c0120");
const HIDDEN_ID = new ObjectId("64b0000000000000000c0121");
const NAME = "e2e-interactive";
const CID = "bafybeibyaywgkimlcfago4nmeov3hirnnl3vabdlrkjnhj332z4dg766su";
const HIDDEN_CID = "bafybeiaz5ge24qwbtl5c24l6sg2dw2uk32hyziwzrixqtg3vnk6fvyph7q";
const PAGE = `<!doctype html><title>E2E Interactive</title><style>html{background:#2a1468;color:#fff}</style><p id="said">Playing</p><script>
const tried = (name, look) => { try { look(); return name + " reached"; } catch { return name + " sealed"; } };
window.report = [tried("cookie", () => document.cookie), tried("storage", () => localStorage.length), tried("site", () => parent.document.title)].join(", ");
document.addEventListener("pointerdown", () => { said.textContent = "Pressed"; });
</script>`;

const interactive = (id: ObjectId, slug: string, cid: string, isPublic: boolean) => ({
  _id: id,
  title: "E2E Interactive",
  slug,
  categories: ["nft"],
  isPublic,
  type: "image",
  secureUrl: `https://res.cloudinary.com/${E2E.cloudName}/image/upload/v1700000000/hm_visuals/media/nfts/${slug}.jpg`,
  createdAt: new Date("2019-01-01T00:00:00Z"),
  updatedAt: new Date("2019-01-01T00:00:00Z"),
  mint: { royaltyPercent: 10, licenceVersion: "2.0", floorMutez: 1_000_000, files: { artifact: { cid, mimeType: "application/x-directory" } } },
  nft: {
    currency: "XTZ",
    editionType: "limited",
    status: "coming-soon",
    price: null,
    editionsTotal: 3,
    editionsRemaining: 3,
    openUntil: null,
    marketplaceUrl: null,
    onchain: { network: "shadownet", contract: contractsOn("shadownet").collection, tokenId: 9990, metadataUri: "ipfs://bafkreie2einteractive" },
  },
});

async function clear() {
  const db = await e2eDb();
  await db.collection("media").deleteMany({ _id: { $in: [ID, HIDDEN_ID] } });
  await db.collection<{ _id: string }>("nft_pages").deleteMany({ _id: { $in: [CID, HIDDEN_CID] } });
}

test.beforeAll(async () => {
  await clear();
  const db = await e2eDb();
  await db.collection("media").insertMany([interactive(ID, NAME, CID, true), interactive(HIDDEN_ID, `${NAME}-hidden`, HIDDEN_CID, false)]);
  const kept = { page: new Binary(Buffer.from(PAGE)), sha256: "", bytes: PAGE.length, draftId: String(ID), createdAt: new Date() };
  await db.collection<{ _id: string }>("nft_pages").insertMany([{ _id: CID, ...kept }, { _id: HIDDEN_CID, ...kept }]);
});
test.afterAll(clear);

test("it plays in the NFT window, sealed off, and a press on it leaves the keys to the window", async ({ page }) => {
  await page.goto(`/nft/${NAME}`);
  const dialog = page.getByRole("dialog", { name: "E2E Interactive" });
  const frame = dialog.locator("iframe");
  await expect(frame).toHaveCSS("opacity", "1", { timeout: 15_000 });
  await expect(frame).toHaveAttribute("sandbox", "allow-scripts");

  const inside = dialog.frameLocator("iframe");
  await expect(inside.locator("#said")).toHaveText("Playing");
  const artwork = page.frames().find((one) => one.url().includes(`/play/${CID}`))!;
  expect(await artwork.evaluate(() => (window as unknown as { report: string }).report)).toBe("cookie sealed, storage sealed, site sealed");

  await inside.locator("html").click({ position: { x: 150, y: 150 } });
  await expect(inside.locator("#said")).toHaveText("Pressed");
  await expect(dialog).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/nft$/);
});

test("full screen is the same artwork playing on, and Escape, the button and Back lead back to the window", async ({ page }) => {
  await page.goto(`/nft/${NAME}`);
  const dialog = page.getByRole("dialog", { name: "E2E Interactive" });
  const inside = dialog.frameLocator("iframe");
  await expect(dialog.locator("iframe")).toHaveCSS("opacity", "1", { timeout: 15_000 });
  await inside.locator("html").click({ position: { x: 150, y: 150 } });
  await expect(inside.locator("#said")).toHaveText("Pressed");

  const enter = page.getByRole("link", { name: "Full screen" });
  const exit = page.getByRole("button", { name: "Exit full screen" });
  await enter.click();
  await expect(page).toHaveURL(new RegExp(`/nft/${NAME}/play$`));
  await expect(exit).toBeFocused();
  const { width, height } = page.viewportSize()!;
  expect(await dialog.locator("iframe").boundingBox()).toEqual({ x: 0, y: 0, width, height });
  const corner = (await exit.boundingBox())!;
  expect([Math.round(width - corner.x - corner.width), Math.round(corner.y)]).toEqual([16, 16]);
  // Never loaded again: it still says what the press in the window made it say.
  await expect(inside.locator("#said")).toHaveText("Pressed");

  // A press on it first: the keys are still the site's.
  await inside.locator("html").click({ position: { x: 300, y: 300 } });
  await expect(dialog).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(new RegExp(`/nft/${NAME}$`));
  await expect(dialog).toBeVisible();
  await expect(exit).toHaveCount(0);

  await enter.click();
  await exit.click();
  await expect(page).toHaveURL(new RegExp(`/nft/${NAME}$`));
  await enter.click();
  await expect(exit).toBeVisible();
  await page.goBack();
  await expect(exit).toHaveCount(0);
  await expect(inside.locator("#said")).toHaveText("Pressed");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/nft$/);
});

test("its full-screen address opened from a link plays at once, and the button and Escape lead to the artwork", async ({ page }) => {
  await page.goto(`/nft/${NAME}/play`);
  await expect(page.frameLocator("iframe").locator("#said")).toHaveText("Playing");
  await expect(page.locator("header, footer")).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/nft/${NAME}$`));
  await page.frameLocator("iframe").locator("html").click({ position: { x: 150, y: 150 } });
  await expect(page.locator("main")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "E2E Interactive" })).toBeVisible();

  await page.goto(`/nft/${NAME}/play`);
  await page.getByRole("link", { name: "Exit full screen" }).click();
  await expect(page.getByRole("dialog", { name: "E2E Interactive" })).toBeVisible();
});

test("its cover stays when its page can't be reached", async ({ page }) => {
  await page.route(`**/play/${CID}`, (route) => route.abort());
  await page.goto(`/nft/${NAME}`);
  const dialog = page.getByRole("dialog", { name: "E2E Interactive" });
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(800);
  await expect(dialog.locator("iframe")).toHaveCount(0);
  await expect(dialog.locator("img").first()).toBeVisible();
});

test("its page is exactly the one that was kept, and only an artwork the site shows has one", async ({ request }) => {
  const response = await request.get(`/play/${CID}`);
  expect(response.status()).toBe(200);
  expect(await response.text()).toBe(PAGE);
  const headers = response.headers();
  expect(headers["content-security-policy"]).toContain("sandbox allow-scripts");
  expect(headers["x-content-type-options"]).toBe("nosniff");

  for (const address of [`/play/${HIDDEN_CID}`, "/play/nope", `/play/${CID}x`]) {
    expect((await request.get(address)).status(), address).toBe(404);
  }
  expect((await request.get(`/nft/${NAME}-hidden/play`)).status()).toBe(404);
  // An artwork with nothing to play has only its own page.
  const still = await request.get("/nft/seed-edition/play", { maxRedirects: 0 });
  expect([still.status(), still.headers()["location"]]).toEqual([308, expect.stringMatching(/\/nft\/seed-edition$/)]);
});
