"use client";

import { usePathname } from "next/navigation";
import { AdminLink } from "./AdminLink";
import { AdminNavBadge } from "./AdminNavBadge";
import { ADMIN_RAIL_ID } from "./AdminRailToggle";
import { HoverLabel } from "./HoverLabel";
import { NAV_GROUPS, isNavItemActive } from "./nav-groups";

/**
 * The admin menu: a floating rail of icons, or of icons with their names; the content beside it follows its width.
 * The markup is the same either way and app/styles/admin-glass.css lays it out from <html>'s data-admin-rail, so the
 * width is right in the first paint. Closed, a row is a round icon with its name on hover and its badge on the icon's
 * corner (outside the round control, which clips what overflows it); open, the icon, the name and the badge at the end.
 * The button that opens and closes it is at the start of the top bar (AdminRailToggle).
 */
export function AdminRail() {
  const pathname = usePathname();

  return (
    <nav id={ADMIN_RAIL_ID} aria-label="Admin" className="hm-glass-rail hm-rail">
      {NAV_GROUPS.map((group) => (
        <div key={group.label} className="hm-rail-group">
          <div className="hm-rail-heading">{group.label}</div>
          <span aria-hidden className="hm-rail-gap" />
          {group.items.map((item) => {
            const Icon = item.icon;
            const active = isNavItemActive(pathname, item.href);
            return (
              <HoverLabel key={item.href} label={item.label} side="right" className="hm-rail-tip">
                <AdminLink
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className="hm-rail-item hm-press hm-press-quick flex items-center rounded-full text-sm"
                >
                  <span className="hm-rail-icon grid shrink-0 place-items-center">
                    <Icon size={18} strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="hm-rail-name">{item.label}</span>
                  <span className="hm-rail-count">
                    <AdminNavBadge href={item.href} />
                  </span>
                </AdminLink>
                <span className="hm-rail-corner">
                  <AdminNavBadge href={item.href} variant="rail" />
                </span>
              </HoverLabel>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
