import { createHash } from "node:crypto";
import { ADMIN_BUILD } from "@/lib/admin-data";
import { getDb } from "./db";
import { getAdminDashboardStats } from "./admin-dashboard";
import { listAdminBlogCategories, listAdminMediaTags, listAdminServiceCatalog } from "./admin-catalog";
import {
  listAdminInquiries,
  listAdminPeople,
  listAdminPrivateGalleries,
  listAdminTestimonials,
} from "./admin-lists";
import { listAdminMediaWithItems } from "./admin-media";
import { loadAdminPages } from "./admin-pages";
import { getVapidPublicKey, listPushDevices } from "./push";
import { getRemovalRequestHistory, getRemovalRequestQueue } from "./removal-requests";
import { loadAdminSecurity } from "./admin-security-state";
import { loadAdminNft } from "./nft-admin";
import { readPhotoDetails } from "./photo-details";
import { loadAdminAlerts } from "./alerts/read";
import { loadAdminBlog } from "@/app/admin/(protected)/blog/lib/server";
import { hiddenPageCount } from "@/app/admin/(protected)/pages/lib/rows";

export async function buildAdminSnapshot({ mediaCount }: { mediaCount: number }) {
  const db = await getDb();
  const [
    stats,
    pages,
    pushDevices,
    inquiries,
    testimonials,
    people,
    galleries,
    media,
    mediaTags,
    blog,
    blogCategories,
    serviceCatalog,
    removalItems,
    removalHistory,
    security,
    nft,
    photoDetails,
    alerts,
  ] = await Promise.all([
    getAdminDashboardStats(),
    loadAdminPages(),
    listPushDevices(),
    listAdminInquiries(),
    listAdminTestimonials(),
    listAdminPeople(),
    listAdminPrivateGalleries(),
    listAdminMediaWithItems(new URLSearchParams({ limit: String(mediaCount) })),
    listAdminMediaTags(db),
    loadAdminBlog(),
    listAdminBlogCategories(db),
    listAdminServiceCatalog(db),
    getRemovalRequestQueue(),
    getRemovalRequestHistory(),
    loadAdminSecurity(),
    loadAdminNft(db),
    readPhotoDetails(db),
    loadAdminAlerts(db),
  ]);

  return {
    build: ADMIN_BUILD,
    dashboard: { stats, hidden: hiddenPageCount(pages.settings) },
    push: { publicKey: getVapidPublicKey(), devices: pushDevices },
    pages,
    inquiries,
    testimonials,
    people,
    galleries,
    media,
    mediaTags,
    blog,
    blogCategories,
    services: serviceCatalog.services,
    serviceCategories: serviceCatalog.categories,
    removal: { items: removalItems, history: removalHistory },
    security,
    nft,
    photoDetails,
    alerts,
  };
}

export type AdminSnapshot = Awaited<ReturnType<typeof buildAdminSnapshot>>;

export function snapshotVersion(snapshot: AdminSnapshot) {
  return createHash("sha256").update(JSON.stringify(snapshot)).digest("base64url");
}
