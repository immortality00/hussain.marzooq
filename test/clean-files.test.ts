import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// A file handed over by an app can come back with a hidden stamp saying which app passed it on (content credentials,
// "c2pa"). Six of the brand files carried one until 2026-12-30. The site's own files carry none.

const filesIn = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesIn(full) : [full];
  });

const own = [...filesIn("public"), ...readdirSync("app").map((name) => path.join("app", name)).filter((file) => /\.(png|ico|jpe?g|svg)$/.test(file))];

describe("the site's own files", () => {
  test("are found", () => expect(own.length).toBeGreaterThan(15));

  test.each(own)("%s carries no hidden stamp", (file) => {
    expect(readFileSync(file).toString("latin1")).not.toMatch(/c2pa|contentauth|trainedAlgorithmicMedia/i);
  });
});
