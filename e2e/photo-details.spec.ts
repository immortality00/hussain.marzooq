import { expect, test } from "@playwright/test";
import { cameraBlock, JFIF, photo } from "../test/support/photos";
import { fieldAfter, freshLoad, signIn } from "./admin-helpers";

// What his photos say about him: set on one page, and written into a photo on its way up. The upload itself is answered in
// the browser, so nothing reaches Cloudinary and the test can read the very file that was sent.

const old = Buffer.from(
  photo([JFIF, cameraBlock({ main: { 0x013b: { text: "Hussain Marzooq" }, 0x8298: { text: "Hussain Marzooq www.hussain-marzooq.com" } }, camera: { 0xa431: { text: "073121000601" } } })])
);

test.describe("photo details", () => {
  test("are saved, and every photo uploaded afterwards says them", async ({ page }) => {
    await page.addInitScript(() => {
      const real = window.fetch;
      window.fetch = async (input, init) => {
        const address = input instanceof Request ? input.url : String(input);
        if (address.includes("/api/sign-cloudinary-params")) return Response.json({ signature: "s", cloudName: "demo", apiKey: "k", publicId: "hm_visuals/media/photography/test", timestamp: 1 });
        if (!address.includes("api.cloudinary.com")) return real(input, init);
        const sent = (init!.body as FormData).get("file") as File;
        (window as unknown as { sent: string }).sent = new TextDecoder("latin1").decode(await sent.arrayBuffer());
        return Response.json({ secure_url: "https://res.cloudinary.com/demo/image/upload/v1/hm_visuals/media/photography/test.jpg", public_id: "hm_visuals/media/photography/test", resource_type: "image", bytes: sent.size });
      };
    });
    await signIn(page);

    await page.goto("/admin/media/list");
    await page.getByRole("link", { name: "Photo details" }).click();
    await expect(page).toHaveURL(/\/admin\/media\/photo-details$/);
    await expect(fieldAfter(page, "Usage terms")).toHaveValue(/Hussain\.Art Collector Licence v[\d.]+: https:\/\/hussain\.art\/licence$/);
    await fieldAfter(page, "Instagram").fill("@by.Hussain.Art");
    await fieldAfter(page, "Email").fill("hello@hussain.art");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Photo details saved.")).toBeVisible();
    await freshLoad(page);
    await expect(fieldAfter(page, "Instagram")).toHaveValue("by.Hussain.Art");
    await expect(page.getByText("Not saved yet")).toBeHidden();

    // A second save from the same page, after the first: nothing else changed it meanwhile.
    await fieldAfter(page, "City").fill("Abu Dhabi");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Photo details saved.")).toBeVisible();

    await page.goto("/admin/media");
    await page.getByRole("button", { name: /^Photography/ }).first().click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.locator("input[type=file]").first().setInputFiles({ name: "muse.jpg", mimeType: "image/jpeg", buffer: old });
    await expect(page.getByText("Updated in the photo: copyright, usage terms, website, Instagram, email, city, country.")).toBeVisible();
    const sent = await page.evaluate(() => (window as unknown as { sent: string }).sent);
    for (const said of ["https://hussain.art", "Hussain.Art Collector Licence", "https://hussain.art/licence", "https://www.instagram.com/by.Hussain.Art/", "hello@hussain.art", "Abu Dhabi", "073121000601"]) expect(sent).toContain(said);
    expect(sent).not.toContain("hussain-marzooq.com");
  });

  test("leaving with unsaved changes asks first", async ({ page }) => {
    await signIn(page);
    await page.goto("/admin/media/photo-details");
    await fieldAfter(page, "City").fill("Paris");
    await page.getByRole("link", { name: "Back to list" }).click();
    await page.getByRole("dialog", { name: "Discard your changes?" }).getByRole("button", { name: "Discard", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/media\/list/);
  });
});
