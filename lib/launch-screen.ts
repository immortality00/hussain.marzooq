import { LOADING_LINES, LOADING_LINE_MS } from "@/lib/loading-lines";
import { serializeJsonLd } from "@/lib/seo/structured-data";
import { HINT_NAME } from "@/lib/auth/session-token";
import { ADMIN_SIGN_IN_PATH } from "@/lib/auth/admin-next-path";
import {
  ADMIN_APP_TITLE,
  ADMIN_MANIFEST_PATH,
  ADMIN_STATUS_BAR_STYLE,
  APPLE_TOUCH_ICON_PATH,
} from "@/lib/admin-app";

export const LAUNCH_SCREEN_PATH = "/launch-screen";
export const SIGNATURE_MASK_PATH = "/brand/signature-mask.webp";

/** The admin's own colours (app/styles/admin-glass.css: the page colour, the text, the muted text), so a cold open
 * goes from this screen to the admin with no change of colour. test/admin-glass-scope.test.ts keeps them in step. */
export const LAUNCH_THEMES = {
  dark: { bg: "#1f1916", fg: "#f6f2ef", muted: "rgb(246 242 239 / 0.62)" },
  light: { bg: "#efe9e4", fg: "#1d1815", muted: "rgb(29 24 21 / 0.8)" },
};

const STYLES = `
:root{color-scheme:dark;--bg:${LAUNCH_THEMES.dark.bg};--fg:${LAUNCH_THEMES.dark.fg};--muted:${LAUNCH_THEMES.dark.muted}}
:root.light{color-scheme:light;--bg:${LAUNCH_THEMES.light.bg};--fg:${LAUNCH_THEMES.light.fg};--muted:${LAUNCH_THEMES.light.muted}}
html,body{margin:0;height:100%;background:var(--bg);color:var(--fg)}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.25rem;padding:0 1.5rem;text-align:center;font-family:-apple-system,BlinkMacSystemFont,system-ui,sans-serif}
.mark{display:block;height:3rem;aspect-ratio:540/265;background:currentColor;-webkit-mask:url(${SIGNATURE_MASK_PATH}) center/contain no-repeat;mask:url(${SIGNATURE_MASK_PATH}) center/contain no-repeat}
.spinner{display:block;width:1.75rem;height:1.75rem;border-radius:9999px;border:1px solid color-mix(in oklch,currentColor 20%,transparent);border-top-color:color-mix(in oklch,currentColor 85%,transparent);animation:spin 900ms linear infinite}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.line{margin:0;min-height:1.25rem;font-size:.875rem;line-height:1.25rem;color:var(--muted)}
.line.in{animation:line-in 320ms cubic-bezier(.2,.7,.2,1) both}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes line-in{from{opacity:0;transform:translateY(4px)}}
@media (prefers-reduced-motion:reduce){.spinner,.line.in{animation:none}}
`;

const THEME_SCRIPT = `try{if(localStorage.getItem("theme")==="light")document.documentElement.className="light"}catch(e){}`;

const LINE_SCRIPT = `(function(){
var lines=${serializeJsonLd(LOADING_LINES)};
var index=Math.floor(Math.random()*lines.length);
var el=document.getElementById("line");
function show(){el.textContent=lines[index%lines.length];el.classList.remove("in");void el.offsetWidth;el.classList.add("in")}
show();
setInterval(function(){index+=1;show()},${LOADING_LINE_MS});
var signIn=${serializeJsonLd(ADMIN_SIGN_IN_PATH)};
var signedIn=document.cookie.split("; ").indexOf(${serializeJsonLd(`${HINT_NAME}=1`)})>=0;
var here=location.pathname+location.search;
var target=signedIn||location.pathname===signIn?location.href:signIn+"?next="+encodeURIComponent(here);
if(location.pathname!==${serializeJsonLd(LAUNCH_SCREEN_PATH)})location.replace(target);
})();`;

export function launchScreenHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="${ADMIN_APP_TITLE}">
<meta name="apple-mobile-web-app-status-bar-style" content="${ADMIN_STATUS_BAR_STYLE}">
<link rel="manifest" href="${ADMIN_MANIFEST_PATH}">
<link rel="apple-touch-icon" href="${APPLE_TOUCH_ICON_PATH}" sizes="180x180" type="image/png">
<title>Hussain.Art</title>
<script>${THEME_SCRIPT}</script>
<style>${STYLES}</style>
</head>
<body>
<span class="mark" aria-hidden="true"></span>
<span class="spinner" aria-hidden="true"></span>
<span class="sr" role="status">Loading</span>
<p class="line" id="line" aria-hidden="true"></p>
<script>${LINE_SCRIPT}</script>
</body>
</html>
`;
}
