import { describe, expect, test } from "vitest";
import { NAV_GROUPS, isNavItemActive } from "@/components/admin/nav-groups";

describe("admin menu", () => {
  const items = NAV_GROUPS.flatMap((group) => group.items);

  test("every screen has its own address, name and icon", () => {
    expect(new Set(items.map((item) => item.href)).size).toBe(items.length);
    expect(new Set(items.map((item) => item.label)).size).toBe(items.length);
    for (const item of items) {
      expect(item.href.startsWith("/admin/")).toBe(true);
      expect(item.icon).toBeTruthy();
    }
  });

  test("sixteen screens, as the menu's row sizes in app/styles/admin-glass.css assume", () => {
    expect(items).toHaveLength(16);
  });

  test("a screen is current on its own address and the ones under it, never on a longer name", () => {
    expect(isNavItemActive("/admin/blog", "/admin/blog")).toBe(true);
    expect(isNavItemActive("/admin/blog/edit", "/admin/blog")).toBe(true);
    expect(isNavItemActive("/admin/blog-categories", "/admin/blog")).toBe(false);
    expect(isNavItemActive("/admin/media/list", "/admin/media/list")).toBe(true);
  });
});
