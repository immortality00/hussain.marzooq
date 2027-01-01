import {
  Bell,
  Briefcase,
  ChartLine,
  Copyright,
  FileText,
  FolderTree,
  GalleryHorizontalEnd,
  Gem,
  Images,
  Inbox,
  Layers,
  LayoutDashboard,
  MessageSquareQuote,
  NotebookPen,
  Tag,
  UserX,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };
export type NavGroup = { label: string; icon: LucideIcon; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    icon: LayoutDashboard,
    items: [
      { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/admin/alerts", label: "Alerts", icon: Bell },
      { href: "/admin/analytics", label: "Analytics", icon: ChartLine },
    ],
  },
  {
    label: "Content",
    icon: Images,
    items: [
      { href: "/admin/media/list", label: "Media", icon: Images },
      { href: "/admin/tags", label: "Tags", icon: Tag },
      { href: "/admin/blog", label: "Blog", icon: NotebookPen },
      { href: "/admin/blog-categories", label: "Blog Categories", icon: FolderTree },
      { href: "/admin/pages", label: "Pages", icon: FileText },
      { href: "/admin/nft", label: "Collections", icon: Gem },
    ],
  },
  {
    label: "People",
    icon: Users,
    items: [
      { href: "/admin/people", label: "People", icon: Users },
      { href: "/admin/removal-requests", label: "Removal Requests", icon: UserX },
      { href: "/admin/testimonials", label: "Testimonials", icon: MessageSquareQuote },
      { href: "/admin/inquiries", label: "Inquiries", icon: Inbox },
    ],
  },
  {
    label: "Services",
    icon: Briefcase,
    items: [
      { href: "/admin/services", label: "Services", icon: Briefcase },
      { href: "/admin/service-categories", label: "Service Categories", icon: Layers },
    ],
  },
  {
    label: "Galleries",
    icon: GalleryHorizontalEnd,
    items: [{ href: "/admin/private-galleries", label: "Galleries", icon: GalleryHorizontalEnd }],
  },
];

export const PHOTO_DETAILS_PATH = "/admin/media/photo-details";

/** Every screen the admin search lists: the menu's, and the one opened from a button on its own screen. */
export const SCREENS = NAV_GROUPS.flatMap((group) => [
  ...group.items.map((item) => ({ ...item, group: group.label })),
  ...(group.label === "Content" ? [{ href: PHOTO_DETAILS_PATH, label: "Photo details", icon: Copyright, group: group.label }] : []),
]);

/** The menu item a path belongs to: its own screen, or a screen under it (the media editor under Media). */
export function isNavItemActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
