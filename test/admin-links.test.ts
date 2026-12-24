import { describe, expect, it } from "vitest";
import {
  adminAlertHref,
  adminAlertsHref,
  adminBlogHref,
  adminBlogPostHref,
  adminDashboardHref,
  adminInquiriesHref,
  adminInquiryHref,
  adminMediaCategoryHref,
  adminMediaStepHref,
  adminNftHref,
  adminPageHref,
  adminPlaceOf,
  adminRemovalHref,
  adminReviewHref,
  adminTestimonialsHref,
} from "@/lib/admin-links";
import { openingStep } from "@/app/admin/(protected)/media/components/MediaWizard";
import { statusFilterOf, statusOf } from "@/app/admin/(protected)/blog/lib/post-status";
import type { BlogListItem } from "@/app/admin/(protected)/blog/lib/types";
import { mediaListHref } from "@/app/admin/(protected)/media/lib/media-list-address";
import { NO_FILTERS } from "@/app/admin/(protected)/media/lib/media-pages";

describe("admin links", () => {
  it("open the dashboard's counts filtered", () => {
    expect(adminTestimonialsHref("pending")).toBe("/admin/testimonials?status=pending");
    expect(adminInquiriesHref("new")).toBe("/admin/inquiries?status=new");
    expect(adminBlogHref("waiting")).toBe("/admin/blog?status=waiting");
    expect(mediaListHref({ ...NO_FILTERS, category: "videography" })).toBe("/admin/media/list?category=videography");
    expect(mediaListHref(NO_FILTERS)).toBe("/admin/media/list");
  });

  it("open an alert's item", () => {
    expect(adminInquiryHref("66a1")).toBe("/admin/inquiries?open=66a1");
    expect(adminReviewHref("66a2")).toBe("/admin/testimonials?review=66a2");
  });

  it("open the watch's places: a Collections page section or row, the dashboard's Security card, an artwork's token panel", () => {
    expect(adminNftHref()).toBe("/admin/nft?chain=tezos");
    expect(adminNftHref("payout")).toBe("/admin/nft?chain=tezos&focus=payout");
    expect(adminDashboardHref("security")).toBe("/admin/dashboard?focus=security");
    expect(adminAlertHref("a b")).toBe("/admin/alerts?alert=a%20b");
    expect(adminAlertsHref()).toBe("/admin/alerts");
    expect(adminAlertsHref("archive")).toBe("/admin/alerts?box=archive");
    expect(adminDashboardHref()).toBe("/admin/dashboard");
    expect(adminMediaStepHref("66a3", "media")).toBe("/admin/media?edit=66a3&step=media");
    expect(adminMediaCategoryHref("nft")).toBe(mediaListHref({ ...NO_FILTERS, category: "nft" }));
  });

  it("read an alert's place back from the link it opens: the page, the row or card, and whether opening it reads the alert", () => {
    expect(adminPlaceOf(adminNftHref("payout"))).toMatchObject({ page: "/admin/nft", row: "payout", opens: false });
    expect(adminPlaceOf(adminNftHref("offers"))).toMatchObject({ page: "/admin/nft", row: "offers", opens: false });
    expect(adminPlaceOf(adminDashboardHref("security"))).toMatchObject({ page: "/admin/dashboard", row: "security", opens: false });
    expect(adminPlaceOf(adminInquiryHref("66a1"))).toMatchObject({ page: "/admin/inquiries", row: "66a1", opens: true });
    expect(adminPlaceOf(adminReviewHref("66a2"))).toMatchObject({ page: "/admin/testimonials", row: "66a2", opens: true });
    expect(adminPlaceOf(adminRemovalHref("66a4"))).toMatchObject({ page: "/admin/removal-requests", row: "66a4", opens: false });
    expect(adminPlaceOf(adminBlogPostHref("66a5"))).toMatchObject({ page: "/admin/blog", row: "66a5", opens: true });
    expect(adminPlaceOf(adminMediaStepHref("66a3", "media"))).toMatchObject({ page: "/admin/media/list", row: "66a3", opens: true });
    expect(adminPlaceOf(adminPageHref("home"))).toEqual({ page: "/admin/pages", row: "home", opens: true, href: "/admin/pages/home" });
    expect(adminPlaceOf(adminNftHref())).toBeNull();
    expect(adminPlaceOf(adminDashboardHref())).toBeNull();
    expect(adminPlaceOf(adminMediaCategoryHref("nft"))).toBeNull();
    expect(adminPlaceOf("https://dns.google/query?name=hussain.art")).toBeNull();
  });

  it("the media editor opens an item on Details, or on the step a link asks for", () => {
    expect(openingStep("")).toBe(2);
    expect(openingStep("media")).toBe(1);
    expect(openingStep("anything")).toBe(2);
  });
});

describe("blog post status", () => {
  const post = (fields: Partial<BlogListItem>): BlogListItem => ({
    id: "p",
    title: "T",
    slug: "t",
    category: "",
    categoryLabel: "",
    isPublished: false,
    publishedAt: null,
    updatedAt: null,
    notifiedAt: null,
    waiting: false,
    ...fields,
  });
  const now = Date.parse("2026-11-18T00:00:00Z");

  it("names each post's status", () => {
    expect(statusOf(post({ waiting: true }), now)).toBe("waiting");
    expect(statusOf(post({}), now)).toBe("draft");
    expect(statusOf(post({ isPublished: true, publishedAt: "2026-12-01T00:00:00Z" }), now)).toBe("scheduled");
    expect(statusOf(post({ isPublished: true, publishedAt: "2026-11-01T00:00:00Z" }), now)).toBe("published");
  });

  it("reads the status filter from the address, anything unknown as All", () => {
    expect(statusFilterOf("waiting")).toBe("waiting");
    expect(statusFilterOf("")).toBe("");
    expect(statusFilterOf("<script>")).toBe("");
  });
});
