import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, test } from "vitest";
import { ADMIN_RAIL_ATTRIBUTE, ADMIN_RAIL_KEY, ADMIN_RAIL_SCRIPT } from "@/lib/admin-rail";
import { LAUNCH_THEMES } from "@/lib/launch-screen";
import { sourceFiles } from "@/test/support/source-files";

const CSS = readFileSync("app/styles/admin-glass.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Every rule of the stylesheet as [full selector (parents joined), declarations], at-rules left out of the selector. */
function rules(css: string) {
  const out: [string, string][] = [];
  const stack: string[] = [];
  let buffer = "";
  for (const char of css) {
    if (char === "{") {
      stack.push(buffer.trim());
      buffer = "";
    } else if (char === "}") {
      const declarations = buffer.trim();
      const selectors = stack.filter((part) => !part.startsWith("@"));
      if (declarations && selectors.length) out.push([selectors.join(" "), declarations]);
      stack.pop();
      buffer = "";
    } else {
      buffer += char;
    }
  }
  return out;
}

const ADMIN_ONLY = /\[data-admin-shell\]|\[data-admin-rail|\.hm-(glass|rail|admin|command)-?/;

function block(selector: string) {
  const found = rules(CSS).find(([full]) => full === selector);
  if (!found) throw new Error(`no rule for ${selector}`);
  return (name: string) => found[1].match(new RegExp(`(?:^|;)\\s*${name}:\\s*([^;]+)`))?.[1].trim();
}

describe("the admin's look stays in the admin", () => {
  test("every rule is for a page holding the admin shell, or for a class only the admin uses", () => {
    expect(rules(CSS).length).toBeGreaterThan(30);
    const strays = rules(CSS).filter(([selector]) => !ADMIN_ONLY.test(selector));
    expect(strays).toEqual([]);
  });

  test("the colour tokens and the page colour change only on a page holding the admin shell", () => {
    const tokenRules = rules(CSS).filter(([selector, body]) => /(^|;)\s*--(background|foreground|card|muted|accent|border)\b/.test(body) || /^:root\b/.test(selector) && /background-color/.test(body));
    expect(tokenRules.length).toBeGreaterThan(0);
    for (const [selector] of tokenRules) expect(selector).toContain("[data-admin-shell]");
  });

  test("the admin-only classes are used by admin code only (the city search, shared with the public form, is styled only inside the admin)", () => {
    const publicFiles = [...sourceFiles("app", /\.tsx?$/), ...sourceFiles("components", /\.tsx?$/)].filter(
      (file) => !file.startsWith("app/admin/") && !file.startsWith("components/admin/") && !file.startsWith("app/styles/"),
    );
    const uses = publicFiles.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/hm-(glass|rail|admin|command)[\w-]*/g)].map((match) => `${file}: ${match[0]}`),
    );
    expect(uses.sort()).toEqual(
      [
        "components/testimonials/review-form/LocationSearch.tsx: hm-admin-field",
        "components/testimonials/review-form/LocationSearch.tsx: hm-admin-field",
        "components/testimonials/review-form/LocationSearch.tsx: hm-admin-menu",
      ].sort(),
    );
    for (const name of ["hm-admin-field", "hm-admin-menu"]) {
      for (const [selector] of rules(CSS).filter(([selector]) => selector.includes(`.${name}`))) {
        expect(selector).toContain("[data-admin-shell]");
      }
    }
  });

  test("a cold open's launch screen uses the admin's own colours, so nothing changes colour on the way in", () => {
    const dark = block(":root.dark:has([data-admin-shell])");
    const light = block(":root:not(.dark):has([data-admin-shell])");
    expect([dark("background-color"), dark("--foreground"), dark("--muted-foreground")]).toEqual([
      LAUNCH_THEMES.dark.bg,
      LAUNCH_THEMES.dark.fg,
      LAUNCH_THEMES.dark.muted,
    ]);
    expect([light("background-color"), light("--foreground"), light("--muted-foreground")]).toEqual([
      LAUNCH_THEMES.light.bg,
      LAUNCH_THEMES.light.fg,
      LAUNCH_THEMES.light.muted,
    ]);
  });
});

describe("the side menu's remembered width", () => {
  function run(stored: string | null, storageThrows = false) {
    const attributes = new Map<string, string>();
    runInNewContext(ADMIN_RAIL_SCRIPT, {
      localStorage: {
        getItem: (key: string) => {
          if (storageThrows) throw new Error("blocked");
          return key === ADMIN_RAIL_KEY ? stored : null;
        },
      },
      document: { documentElement: { setAttribute: (name: string, value: string) => attributes.set(name, value) } },
    });
    return attributes.get(ADMIN_RAIL_ATTRIBUTE) ?? null;
  }

  test("is put on <html> before the first paint when the names were left showing", () => {
    expect(run("labels")).toBe("labels");
  });

  test("leaves <html> alone otherwise, or when storage is blocked", () => {
    expect(run(null)).toBeNull();
    expect(run("icons")).toBeNull();
    expect(run("labels", true)).toBeNull();
  });

  test("the stylesheet lays the menu out from that same attribute", () => {
    expect(CSS).toContain(`:root[${ADMIN_RAIL_ATTRIBUTE}="labels"]`);
  });

  test("the script runs at the top of every page's body, before anything is drawn", () => {
    const root = readFileSync("components/site/RootDocument.tsx", "utf8");
    expect(root).toMatch(/<body>\s*<script>\{ADMIN_RAIL_SCRIPT\}<\/script>/);
  });
});
