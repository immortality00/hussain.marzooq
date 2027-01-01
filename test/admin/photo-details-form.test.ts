// @vitest-environment jsdom
import { createElement } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const { slices, sent, reply } = vi.hoisted(() => ({
  slices: {} as Record<string, unknown>,
  sent: [] as { values: Record<string, string>; expected: unknown }[],
  reply: { next: null as (() => unknown) | null },
}));
vi.mock("@/hooks/useAdminData", () => ({
  useAdminSlice: (key: string) => [slices[key], (next: unknown) => void (slices[key] = next)],
}));
vi.mock("@/lib/client/photo-details-api", () => ({
  savePhotoDetails: async (values: Record<string, string>, expected: unknown) => {
    sent.push({ values, expected });
    if (reply.next) return reply.next();
    return { ...values, earlier: {}, updatedAt: "2027-01-01T10:00:00.000Z" };
  },
}));
vi.mock("@/components/admin/action-feedback/AdminActionFeedback", () => ({
  AdminActionFeedback: ({ feedback }: { feedback: { text: string } | null }) => createElement("p", { "data-testid": "said" }, feedback?.text ?? ""),
}));

import { PhotoDetailsForm } from "@/app/admin/(protected)/media/photo-details/PhotoDetailsForm";
import { PHOTO_USAGE_TERMS } from "@/lib/nft/licences";
import { NO_PHOTO_DETAILS } from "@/lib/photo-details";
import { RecordChangedError } from "@/lib/record-changed";

// The labels sit above their fields without being tied to them (the house field), so a field is found by its place.
const field = (label: string) => screen.getByText(label).parentElement!.querySelector("input, textarea") as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const save = async () => act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save" })));
const said = () => screen.getByTestId("said").textContent;

beforeEach(() => {
  sent.length = 0;
  reply.next = null;
  slices.photoDetails = NO_PHOTO_DETAILS;
  slices.pages = { sections: { about: { profile: { name: "Hussain Marzooq", email: "hello@hussain.art", links: ["https://www.instagram.com/by.Hussain.Art/"], city: "Dubai", country: "United Arab Emirates" } } } };
});
afterEach(cleanup);

test("before the first save it holds what the site already says, and says it isn't saved yet", async () => {
  render(createElement(PhotoDetailsForm));
  expect(["Name", "Copyright", "Website", "Instagram", "Email", "City"].map((label) => field(label).value)).toEqual(["Hussain Marzooq", "Hussain Marzooq", "https://hussain.art", "by.Hussain.Art", "hello@hussain.art", "Dubai"]);
  expect(field("Usage terms").value).toBe(PHOTO_USAGE_TERMS);
  expect(screen.queryByText("Not saved yet")).not.toBeNull();
  await save();
  expect(sent).toEqual([{ values: expect.objectContaining({ website: "https://hussain.art", instagram: "by.Hussain.Art" }), expected: null }]);
  expect(said()).toBe("Photo details saved.");
  expect(screen.queryByText("Not saved yet")).toBeNull();
  expect(slices.photoDetails).toMatchObject({ updatedAt: "2027-01-01T10:00:00.000Z" });
});

test("a saved page shows what was saved, blanks included, and marks a wrong field as it is typed", () => {
  slices.photoDetails = { ...NO_PHOTO_DETAILS, name: "Hussain.Art", updatedAt: "2027-01-01T09:00:00.000Z" };
  render(createElement(PhotoDetailsForm));
  expect(["Name", "Usage terms", "Email"].map((label) => field(label).value)).toEqual(["Hussain.Art", "", ""]);
  expect(field("Email").getAttribute("aria-invalid")).toBeNull();
  type("Email", "nope");
  type("Website", "not a site");
  expect([field("Email"), field("Website"), field("Phone")].map((input) => input.getAttribute("aria-invalid"))).toEqual(["true", "true", null]);
});

test("a refusal is said with its reason, and what was typed stays", async () => {
  render(createElement(PhotoDetailsForm));
  type("Phone", "call me");
  reply.next = () => Promise.reject(new Error("Phone isn't a valid number."));
  await save();
  expect(said()).toBe("Not saved: Phone isn't a valid number.");
  expect(field("Phone").value).toBe("call me");
});

test("changed on another device meanwhile: it asks, and can load the newer version", async () => {
  const newer = { ...NO_PHOTO_DETAILS, name: "Hussain Marzooq", city: "Paris", updatedAt: "2027-01-01T11:00:00.000Z" };
  slices.photoDetails = { ...newer, city: "Dubai", updatedAt: "2027-01-01T09:00:00.000Z" };
  render(createElement(PhotoDetailsForm));
  reply.next = () => Promise.reject(new RecordChangedError(newer));
  await save();
  fireEvent.click(await screen.findByRole("button", { name: "Load the newer version" }));
  await waitFor(() => expect(field("City").value).toBe("Paris"));
  expect(sent[0]!.expected).toBe("2027-01-01T09:00:00.000Z");
});
