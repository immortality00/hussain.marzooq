import type { LucideIcon } from "lucide-react";
import {
  Bell,
  Briefcase,
  GalleryHorizontalEnd,
  Images,
  Inbox,
  MessageSquareQuote,
  NotebookPen,
  Search,
  Tag,
  Users,
} from "lucide-react";
import { adminAlertHref, adminBlogPostHref, adminInquiryHref, adminReviewHref } from "@/lib/admin-links";
import type { AdminSnapshot } from "@/lib/server/admin-snapshot";
import { NAV_GROUPS } from "../nav-groups";

export type CommandResult = { key: string; group: string; label: string; detail: string | null; href: string; icon: LucideIcon };

/** At most this many matches a kind, so one kind never pushes the others out of view. */
export const PER_GROUP = 6;

function plain(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function matches(query: string, ...texts: (string | null | undefined)[]) {
  return texts.some((text) => text && plain(text).includes(query));
}

const detailOf = (...parts: (string | number | null | undefined)[]) => parts.filter(Boolean).join(" · ") || null;

function pick<T>(items: readonly T[], query: string, texts: (item: T) => (string | null | undefined)[], toResult: (item: T) => CommandResult) {
  return items.filter((item) => matches(query, ...texts(item))).slice(0, PER_GROUP).map(toResult);
}

/**
 * The ⌘K search: every screen, then what the admin data on this device holds — media (and a row that searches the
 * whole library, which this device holds only part of), blog posts, people, galleries, services, tags, testimonials,
 * inquiries and open alerts. Accents and capitals are ignored.
 */
export function searchAdmin(text: string, data: AdminSnapshot | null): CommandResult[] {
  const typed = text.trim();
  const query = plain(typed);
  const screens = NAV_GROUPS.flatMap((group) =>
    group.items
      .filter((item) => !query || matches(query, item.label, group.label))
      .map((item) => ({ key: item.href, group: "Screens", label: item.label, detail: group.label, href: item.href, icon: item.icon })),
  );
  if (!query || !data) return screens;

  const media = pick(data.media.items, query, (item) => [item.title, item.event, item.location, ...item.people], (item) => ({
    key: `media:${item.id}`,
    group: "Media",
    label: item.title || "Untitled",
    detail: detailOf(item.categories[0], item.year),
    href: `/admin/media?edit=${encodeURIComponent(item.id)}`,
    icon: Images,
  }));
  const allMedia: CommandResult = {
    key: "media:search",
    group: "Media",
    label: `Search all media for “${typed}”`,
    detail: null,
    href: `/admin/media/list?q=${encodeURIComponent(typed)}`,
    icon: Search,
  };

  const posts = pick(data.blog.posts, query, (post) => [post.title, post.slug, post.categoryLabel], (post) => ({
    key: `post:${post.id}`,
    group: "Blog",
    label: post.title || "Untitled",
    detail: detailOf(post.isPublished ? "Published" : "Draft", post.categoryLabel),
    href: adminBlogPostHref(post.id),
    icon: NotebookPen,
  }));

  const people = pick(data.people, query, (person) => [person.name, person.slug], (person) => ({
    key: `person:${person.id}`,
    group: "People",
    label: person.name,
    detail: person.slug,
    href: `/admin/people?q=${encodeURIComponent(person.name)}`,
    icon: Users,
  }));

  const galleries = pick(data.galleries, query, (gallery) => [gallery.title, gallery.slug], (gallery) => ({
    key: `gallery:${gallery.id}`,
    group: "Galleries",
    label: gallery.title,
    detail: detailOf(gallery.visibility === "public" ? "Public" : "Private", gallery.slug),
    href: `/admin/private-galleries?q=${encodeURIComponent(gallery.title)}`,
    icon: GalleryHorizontalEnd,
  }));

  const services = pick(data.services, query, (service) => [service.name, service.slug, service.category], (service) => ({
    key: `service:${service.id}`,
    group: "Services",
    label: service.name,
    detail: detailOf(service.category, service.isArchived ? "Archived" : service.isActive ? null : "Inactive"),
    href: "/admin/services",
    icon: Briefcase,
  }));

  const tags = pick(data.mediaTags, query, (tag) => [tag.label, tag.slug], (tag) => ({
    key: `tag:${tag.id}`,
    group: "Tags",
    label: tag.label,
    detail: tag.slug,
    href: "/admin/tags",
    icon: Tag,
  }));

  const reviews = pick(data.testimonials, query, (review) => [review.name, review.email, review.location, review.review], (review) => ({
    key: `review:${review.id}`,
    group: "Testimonials",
    label: review.name,
    detail: detailOf(review.suspectedSpam ? "Suspected spam" : review.isApproved ? "Approved" : "Pending", review.location),
    href: adminReviewHref(review.id),
    icon: MessageSquareQuote,
  }));

  const inquiries = pick(data.inquiries, query, (inquiry) => [inquiry.name, inquiry.email, inquiry.serviceName, inquiry.message], (inquiry) => ({
    key: `inquiry:${inquiry.id}`,
    group: "Inquiries",
    label: inquiry.name || inquiry.email || "Inquiry",
    detail: detailOf(inquiry.email, inquiry.serviceName),
    href: adminInquiryHref(inquiry.id),
    icon: Inbox,
  }));

  const alerts = pick(data.alerts.open, query, (alert) => [alert.title, alert.body], (alert) => ({
    key: `alert:${alert.id}`,
    group: "Alerts",
    label: alert.title,
    detail: alert.body || null,
    href: adminAlertHref(alert.id),
    icon: Bell,
  }));

  return [...screens, ...media, allMedia, ...posts, ...people, ...galleries, ...services, ...tags, ...reviews, ...inquiries, ...alerts];
}
