import { beforeEach, describe, expect, test, vi } from "vitest";

const { sendAdminPush, sendInquiryNotification, sendTestimonialNotification, sendRemovalRequestNotification, sendWatchNotification, after } =
  vi.hoisted(() => ({
    sendAdminPush: vi.fn(async () => ({ sent: 1, removed: 0, failed: 0 })),
    sendInquiryNotification: vi.fn(async () => true),
    sendTestimonialNotification: vi.fn(async () => true),
    sendRemovalRequestNotification: vi.fn(async () => true),
    sendWatchNotification: vi.fn(async (_message: unknown, email: boolean) => email),
    after: vi.fn(),
  }));

vi.mock("@/lib/server/push", () => ({ sendAdminPush }));
vi.mock("@/lib/server/email", () => ({
  sendInquiryNotification,
  sendTestimonialNotification,
  sendRemovalRequestNotification,
  sendWatchNotification,
}));
vi.mock("next/server", () => ({ after }));

import {
  adminAlertPush,
  deliverAdminAlert,
  queueAdminAlert,
  snippet,
  type AdminAlert,
} from "@/lib/server/admin-alerts";

const inquiry: AdminAlert = {
  kind: "inquiry",
  id: "66a1b2c3d4e5f60718293a4b",
  name: "Sara",
  email: "sara@example.com",
  message: "Hi,\n\nwe'd like a wedding film in March.",
  serviceName: "Wedding Film",
  category: "videography",
  source: null,
};

const removal: AdminAlert = {
  kind: "removal-request",
  personName: "Omar",
  slug: "omar",
  email: "omar@example.com",
  reason: "Please take my photos down.",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("snippet", () => {
  test("flattens whitespace and truncates with an ellipsis", () => {
    expect(snippet("a\n\n b   c")).toBe("a b c");
    const long = snippet("word ".repeat(100), 20);
    expect(long.length).toBeLessThanOrEqual(20);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("adminAlertPush", () => {
  test("inquiry opens that inquiry and leads with the service", () => {
    expect(adminAlertPush(inquiry)).toEqual({
      title: "New inquiry from Sara",
      body: "Wedding Film · Hi, we'd like a wedding film in March.",
      url: "/admin/inquiries?open=66a1b2c3d4e5f60718293a4b",
    });
  });

  test("testimonial shows the rating and opens that review", () => {
    const payload = adminAlertPush({
      kind: "testimonial",
      id: "66a1b2c3d4e5f60718293a4c",
      name: "Lina",
      email: "lina@example.com",
      review: "Beautiful work.",
      rating: 4,
      about: null,
    });
    expect(payload.title).toBe("New review from Lina");
    expect(payload.body).toBe("★★★★☆ · Beautiful work.");
    expect(payload.url).toBe("/admin/testimonials?review=66a1b2c3d4e5f60718293a4c");
  });

  test("removal request links to removal requests", () => {
    expect(adminAlertPush(removal)).toEqual({
      title: "Removal request for Omar",
      body: "Please take my photos down.",
      url: "/admin/removal-requests",
    });
  });
});

describe("deliverAdminAlert", () => {
  test("sends the matching email and a push", async () => {
    await deliverAdminAlert(removal);
    expect(sendRemovalRequestNotification).toHaveBeenCalledWith(removal);
    expect(sendAdminPush).toHaveBeenCalledWith(adminAlertPush(removal));
    expect(sendInquiryNotification).not.toHaveBeenCalled();
  });

  test("a failing email does not stop the push, and is logged", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sendInquiryNotification.mockRejectedValueOnce(new Error("Resend rejected"));

    expect(await deliverAdminAlert(inquiry)).toEqual({ emailed: false, emailFailed: true, pushed: 1, pushFailed: false });

    expect(sendAdminPush).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith("[admin-alert] inquiry email failed", expect.any(Error));
    error.mockRestore();
  });

  test("says what reached Hussain: the email, and how many devices the push reached", async () => {
    expect(await deliverAdminAlert(removal)).toEqual({ emailed: true, emailFailed: false, pushed: 1, pushFailed: false });
    sendRemovalRequestNotification.mockResolvedValueOnce(false);
    sendAdminPush.mockResolvedValueOnce({ sent: 0, removed: 0, failed: 2 });
    expect(await deliverAdminAlert(removal)).toEqual({ emailed: false, emailFailed: false, pushed: 0, pushFailed: true });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sendAdminPush.mockRejectedValueOnce(new Error("database down"));
    expect(await deliverAdminAlert(removal)).toMatchObject({ pushed: 0, pushFailed: true });
    error.mockRestore();
  });

  test("a watch alert pushes its own title, text and page, and is emailed only when allowed", async () => {
    const message = { title: "Payout vote", body: "The admin wallet voted.", lines: ["The admin wallet voted."], url: "/admin/nft" };
    expect(adminAlertPush({ kind: "watch", message, email: true })).toEqual({ title: "Payout vote", body: "The admin wallet voted.", url: "/admin/nft" });

    expect(await deliverAdminAlert({ kind: "watch", message, email: false })).toMatchObject({ emailed: false, pushed: 1 });
    expect(sendWatchNotification).toHaveBeenLastCalledWith(message, false);
    expect(await deliverAdminAlert({ kind: "watch", message, email: true })).toMatchObject({ emailed: true, pushed: 1 });
  });
});

describe("queueAdminAlert", () => {
  test("defers delivery to after() so it outlives the response", () => {
    queueAdminAlert(inquiry);
    expect(after).toHaveBeenCalledTimes(1);
    expect(sendInquiryNotification).not.toHaveBeenCalled();
  });

  test("delivers immediately when after() is unavailable", async () => {
    after.mockImplementationOnce(() => {
      throw new Error("outside a request scope");
    });
    queueAdminAlert(inquiry);
    await vi.waitFor(() => expect(sendInquiryNotification).toHaveBeenCalledTimes(1));
  });
});
