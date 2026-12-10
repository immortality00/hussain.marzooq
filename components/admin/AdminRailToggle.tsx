"use client";

import { useEffect } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { usePersistedChoice } from "@/hooks/usePersistedChoice";
import { ADMIN_RAIL_KEY, applyAdminRail, isRail, type Rail } from "@/lib/admin-rail";
import { adminButtonClasses } from "./AdminButton";
import { HoverLabel } from "./HoverLabel";

export const ADMIN_RAIL_ID = "admin-rail";

/** The button at the start of the top bar that widens and narrows the side menu (from 768px, where the menu shows).
 * The menu's layout follows an attribute on <html> (lib/admin-rail.ts), set before the first paint; this button keeps
 * it, and the remembered choice, up to date. Both icons are drawn and the stylesheet shows the right one, so the
 * button is right in the first paint too. */
export function AdminRailToggle() {
  const [rail, setRail] = usePersistedChoice<Rail>(ADMIN_RAIL_KEY, "icons", isRail);
  const open = rail === "labels";
  const label = open ? "Collapse sidebar" : "Expand sidebar";

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === ADMIN_RAIL_KEY) applyAdminRail(event.newValue === "labels" ? "labels" : "icons");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function toggle() {
    const next: Rail = open ? "icons" : "labels";
    applyAdminRail(next);
    setRail(next);
  }

  return (
    <div className="hidden shrink-0 md:block">
      <HoverLabel label={label} side="bottom">
        <button
          type="button"
          aria-label={label}
          aria-expanded={open}
          aria-controls={ADMIN_RAIL_ID}
          onClick={toggle}
          className={adminButtonClasses("ghost", "sm", "px-2.5")}
        >
          <PanelLeftOpen size={16} aria-hidden className="hm-rail-when-closed" />
          <PanelLeftClose size={16} aria-hidden className="hm-rail-when-open" />
        </button>
      </HoverLabel>
    </div>
  );
}
