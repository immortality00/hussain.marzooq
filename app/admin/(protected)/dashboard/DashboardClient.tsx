"use client";

import {
  Bitcoin,
  Camera,
  Clapperboard,
  EyeOff,
  Globe,
  Hourglass,
  ImageOff,
  Inbox,
  KeyRound,
  NotebookPen,
  Palette,
  Radar,
  ScrollText,
  Star,
  UserPen,
  UserX,
  Video,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AlertPlaceProvider } from "@/components/admin/alerts/place";
import { DashboardCopy } from "@/components/admin/DashboardCopy";
import { PushNotificationsCard } from "@/components/admin/push/PushNotificationsCard";
import { SecurityCard } from "@/components/admin/security/SecurityCard";
import { useAddressValues } from "@/hooks/useAddressValues";
import { useAdminData, useAdminPreview } from "@/hooks/useAdminData";
import { useRevealFocus } from "@/hooks/useRevealFocus";
import {
  adminAlertsHref,
  adminBlogHref,
  adminDashboardHref,
  adminInquiriesHref,
  adminNftHref,
  adminTestimonialsHref,
  DASHBOARD_PARAMS,
} from "@/lib/admin-links";
import { countSeverity, totalOf, type AlertSource } from "@/lib/alerts";
import { mediaListHref } from "../media/lib/media-list-address";
import { NO_FILTERS } from "../media/lib/media-pages";
import { Library, NeedsAttention, type AttentionItem } from "./DashboardParts";

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  photography: Camera,
  videography: Video,
  showreel: Clapperboard,
  nft: Bitcoin,
  art: Palette,
};

/** The dashboard: what needs attention, the library, notifications and security. A card an alert is about (Security,
 * Notifications) carries its badge; one an alert's link opened is outlined. */
export default function DashboardClient() {
  const snapshot = useAdminPreview();
  const loaded = Boolean(useAdminData());
  const [address] = useAddressValues(DASHBOARD_PARAMS);
  useRevealFocus(address.focus, loaded);
  if (!snapshot) return null;
  const { stats, hidden } = snapshot.dashboard;
  const { alerts } = snapshot;
  const { media } = stats;
  // Each kind's number by the one rule — its unread alerts, so reading one lowers it here as everywhere — in the
  // colour of the most serious of them; the pages switched off are his choice, not an alert.
  const kind = (source: AlertSource, icon: LucideIcon, label: string, href: string): AttentionItem => {
    const counts = alerts.sources[source];
    return { icon, label, href, count: counts ? totalOf(counts) : 0, tone: counts ? countSeverity(counts) : undefined };
  };
  const columns: AttentionItem[][] = [
    [
      kind("contracts", ScrollText, "Contracts", adminNftHref("contracts")),
      kind("wallets", Wallet, "Wallets", adminNftHref("wallets")),
      kind("domains", Globe, "Domains", adminAlertsHref()),
      kind("sign-in", KeyRound, "Sign-ins", adminDashboardHref("security")),
      kind("watch", Radar, "Watch checks", adminAlertsHref()),
      kind("you", UserPen, "Your changes", adminAlertsHref()),
    ],
    [
      kind("inquiries", Inbox, "New inquiries", adminInquiriesHref("new")),
      kind("reviews", Star, "Testimonials to review", adminTestimonialsHref("pending")),
      kind("privacy", UserX, "Removal requests", "/admin/removal-requests"),
      kind("blog", NotebookPen, "Blog drafts waiting", adminBlogHref("waiting")),
      kind("minting", Hourglass, "Unfinished mints", adminNftHref("unfinished")),
      kind("pages", ImageOff, "Pages missing an image", "/admin/pages"),
      { icon: EyeOff, label: "Pages hidden from the site", count: hidden, href: "/admin/pages" },
    ],
  ];

  const hiddenMedia = media.total - media.public - (media.scheduled ?? 0);
  const visibility = [`${media.public} public`, media.scheduled ? `${media.scheduled} scheduled` : null, `${hiddenMedia} hidden`]
    .filter(Boolean)
    .join(" · ");

  return (
    <AlertPlaceProvider page="/admin/dashboard" focus={address.focus}>
      <div className="space-y-4">
        <DashboardCopy />
        <AdminPageHeader title="Dashboard" />
        <NeedsAttention columns={columns} />
        <Library
          counts={[
            { label: "Media", value: media.total, href: "/admin/media/list" },
            { label: "People", value: stats.people, href: "/admin/people" },
            { label: "Services", value: stats.services, href: "/admin/services" },
            { label: "Galleries", value: stats.privateGalleries, href: "/admin/private-galleries" },
            { label: "Testimonials", value: stats.testimonials.total, href: "/admin/testimonials" },
            { label: "Inquiries", value: stats.inquiries.active, href: "/admin/inquiries" },
          ]}
          categories={media.byCategory.map((category) => ({
            icon: CATEGORY_ICONS[category.key] ?? Camera,
            label: category.label,
            value: category.count,
            href: mediaListHref({ ...NO_FILTERS, category: category.key }),
          }))}
          visibility={visibility}
        />
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <PushNotificationsCard publicKey={snapshot.push.publicKey} devices={snapshot.push.devices} />
          <SecurityCard />
        </div>
      </div>
    </AlertPlaceProvider>
  );
}
