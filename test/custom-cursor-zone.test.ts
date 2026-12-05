// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { TEXT_FIELDS, zoneFor } from "@/components/site/CustomCursor";

// The custom cursor's ring: smaller over anything pressed — a link outside a picture included — larger over pictures
// and cards, and it hides over a text field for the I-beam.

function page(html: string) {
  document.body.innerHTML = html;
  return (selector: string) => document.querySelector(selector)!;
}

describe("the ring over what is under it", () => {
  test("shrinks over buttons, chips and plain links alike", () => {
    const at = page(`<button id="b">Book</button><a id="a" href="/about">About</a><span class="hm-chip" id="c">Tag</span><p id="p">Text</p>`);
    expect(zoneFor(at("#b"))).toBe(0.5);
    expect(zoneFor(at("#a"))).toBe(0.5);
    expect(zoneFor(at("#c"))).toBe(0.5);
    expect(zoneFor(at("#p"))).toBe(1);
    expect(zoneFor(null)).toBe(1);
  });

  test("grows over a picture, a card's link included; a button on the card still shrinks it", () => {
    const at = page(`<div data-cursor-expand><a id="cover" href="/work"></a><img id="img" alt=""/><span class="hm-btn" id="pill">View</span></div>`);
    expect(zoneFor(at("#cover"))).toBe(1.6);
    expect(zoneFor(at("#img"))).toBe(1.6);
    expect(zoneFor(at("#pill"))).toBe(0.5);
  });

  test("a text field is one, a checkbox or a button isn't", () => {
    const at = page(`<input id="t"/><input id="e" type="email"/><textarea id="x"></textarea><input id="c" type="checkbox"/><input id="s" type="submit"/>`);
    for (const id of ["#t", "#e", "#x"]) expect(at(id).matches(TEXT_FIELDS), id).toBe(true);
    for (const id of ["#c", "#s"]) expect(at(id).matches(TEXT_FIELDS), id).toBe(false);
  });
});
