import { expect, test } from "@playwright/test";
import { E2E } from "./fixtures";
import { freshLoad, openScreen, signIn } from "./admin-helpers";

test.describe("admin inbox", () => {
  test("opening an inquiry reads its alert: its badges drop at once, and a fresh load agrees", async ({ page }) => {
    await signIn(page);
    // The seeded new inquiry is an unread alert on its row; the menu's Inquiries item counts it.
    const menuBadge = (item: RegExp) => page.locator("aside").getByRole("link", { name: item }).getByText(/ unread$/);
    const rowBadge = page.getByText(`Unread alert: New inquiry from ${E2E.inquiryName}`);
    await expect(menuBadge(/^Inquiries/)).toHaveText("1 unread");
    // The dashboard's Needs attention counts it by the same rule.
    const attention = (label: string) => page.getByRole("link", { name: new RegExp(`^${label}`) });
    await expect(attention("New inquiries")).toHaveAccessibleName(/^New inquiries\s*1$/);

    const checked = page.waitForResponse((response) => response.url().includes("/api/admin/snapshot"));
    await openScreen(page, "Inquiries");
    await checked;
    await expect(rowBadge).toHaveCount(1);
    await page.route(/\/api\/admin\/snapshot/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      await route.continue();
    });
    await page.getByRole("button", { name: new RegExp(E2E.inquiryName) }).click();
    await expect(menuBadge(/^Inquiries/)).toHaveCount(0, { timeout: 2_000 });
    await expect(rowBadge).toHaveCount(0);

    // The held data check is still sleeping; the reload below aborts it, and a plain
    // unroute would let its late route.continue() fail the test ("Route is already handled").
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await freshLoad(page);
    await expect(menuBadge(/^Testimonials/)).toHaveText("1 unread");
    await expect(menuBadge(/^Inquiries/)).toHaveCount(0);
    await openScreen(page, "Dashboard");
    await expect(attention("Testimonials to review")).toHaveAccessibleName(/^Testimonials to review\s*1$/);
    await expect(attention("New inquiries")).toHaveAccessibleName(/^New inquiries\s*0$/);
  });

  test("approving a review shows at once and stays after a fresh load", async ({ page }) => {
    await signIn(page);
    await openScreen(page, "Testimonials");
    await page.getByRole("button", { name: "Approve", exact: true }).first().click();
    await expect(page.getByText("Review approved.")).toBeVisible();
    await freshLoad(page);
    await page.getByRole("button", { name: "Approved", exact: true }).click();
    await expect(page.getByText(E2E.reviewerName).first()).toBeVisible();
  });

  test("dismissing a removal request moves it to the history, and a fresh load agrees", async ({ page }) => {
    await signIn(page);
    await openScreen(page, "Removal Requests");
    await page.getByRole("button", { name: "Dismiss", exact: true }).first().click();
    const question = page.getByRole("dialog", { name: `Dismiss the request from “${E2E.personName}”?` });
    await question.getByRole("button", { name: "Dismiss", exact: true }).click();
    await expect(page.getByText("Request dismissed.")).toBeVisible();
    await expect(page.getByText("No requests to review.")).toBeVisible();
    await freshLoad(page);
    await expect(page.getByText("No requests to review.")).toBeVisible();
    await expect(page.getByText(E2E.personName).first()).toBeVisible();
  });
});
