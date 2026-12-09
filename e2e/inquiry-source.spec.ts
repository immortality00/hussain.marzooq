import { expect, test } from "@playwright/test";
import { signIn } from "./admin-helpers";

// LEAD1: an inquiry carries where its visit came from — here a link ChatGPT tagged — and the visitor's own answer,
// and Admin → Inquiries shows both on its row.

test("an inquiry sent from a link ChatGPT tagged shows where it came from in admin", async ({ page }) => {
  const name = `Source Visitor ${Date.now()}`;
  await page.goto("/contact?utm_source=chatgpt.com");

  await page.getByPlaceholder("Your name").fill(name);
  await page.getByPlaceholder("you@email.com").fill("source-visitor@example.com");
  await page.getByRole("combobox", { name: "Service" }).selectOption({ index: 1 });
  await page.getByPlaceholder("Tell me about your project").fill("Found you through an assistant.");
  await page.getByRole("combobox", { name: "How did you find me?" }).selectOption({ label: "ChatGPT or another AI assistant" });

  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("status")).toHaveText("Sent. I'll get back to you soon.", { timeout: 20_000 });

  await signIn(page);
  await page.goto("/admin/inquiries");
  const row = page.locator("[data-list-row]").filter({ hasText: name });
  await expect(row.getByText("From chatgpt.com · Said: ChatGPT or another AI assistant")).toBeVisible({ timeout: 20_000 });

  await row.getByText(name, { exact: true }).click();
  await expect(row.getByText("/contact", { exact: true })).toBeVisible();
});
