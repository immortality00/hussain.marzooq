/** The admin side menu's width, remembered on this device: icons only (the default), or icons with their names. */
export const ADMIN_RAIL_KEY = "hm.admin.rail";

/** Set on <html> while the menu shows the names; app/styles/admin-glass.css lays the menu out from it. */
export const ADMIN_RAIL_ATTRIBUTE = "data-admin-rail";

export const RAIL_STATES = ["icons", "labels"] as const;
export type Rail = (typeof RAIL_STATES)[number];
export const isRail = (value: string): value is Rail => (RAIL_STATES as readonly string[]).includes(value);

/**
 * Run inline at the top of <body> (RootDocument) on every full page load, so the menu is drawn at its remembered width
 * in the first paint instead of jumping once React has loaded. It is in the root layout because a React-made <script>
 * never runs, and the root layout is the one part of the page React never makes again in the browser.
 */
export const ADMIN_RAIL_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(ADMIN_RAIL_KEY)})==="labels")document.documentElement.setAttribute(${JSON.stringify(ADMIN_RAIL_ATTRIBUTE)},"labels")}catch(e){}`;

/** Puts the remembered width on <html> (the toggle, and another tab changing it). */
export function applyAdminRail(rail: Rail) {
  if (rail === "labels") document.documentElement.setAttribute(ADMIN_RAIL_ATTRIBUTE, "labels");
  else document.documentElement.removeAttribute(ADMIN_RAIL_ATTRIBUTE);
}
