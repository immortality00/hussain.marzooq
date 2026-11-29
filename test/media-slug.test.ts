import { describe, expect, test } from "vitest";
import {
  isObjectIdHex,
  isReservedName,
  isWorkNameParam,
  nameFitsTitle,
  numberedName,
  workKindOf,
  workNameBase,
  WORK_NAME_MAX,
} from "@/lib/media-slug";

describe("a work's name from its title", () => {
  test("is the title in lowercase with every other character a dash", () => {
    expect(workNameBase("Kayce & Sara Salsa show in ADIDF", "film")).toBe("kayce-sara-salsa-show-in-adidf");
    expect(workNameBase("1O1A0735 1", "photo")).toBe("1o1a0735-1");
    expect(workNameBase("  --Hello!!  ", "photo")).toBe("hello");
  });

  test("drops accents instead of breaking the word", () => {
    expect(workNameBase("Adrián Rodríguez", "photo")).toBe("adrian-rodriguez");
    expect(workNameBase("Crème brûlée", "photo")).toBe("creme-brulee");
  });

  test("names a title with no Latin letters or digits by what the work is", () => {
    expect(workNameBase("مرحبا", "photo")).toBe("photo");
    expect(workNameBase("", "film")).toBe("film");
    expect(workNameBase("—", "artwork")).toBe("artwork");
  });

  test("stops at 80 characters, on a word when it can", () => {
    const title = "A very long title that goes on and on about a dance festival somewhere far away in the desert";
    const name = workNameBase(title, "film");
    expect(name.length).toBeLessThanOrEqual(WORK_NAME_MAX);
    expect(name.endsWith("-")).toBe(false);
    expect(title.toLowerCase().replaceAll(" ", "-").startsWith(name)).toBe(true);
  });

  test("numbers a repeated title from 2", () => {
    expect(numberedName("show", 1)).toBe("show");
    expect(numberedName("show", 2)).toBe("show-2");
  });
});

describe("whether a name still fits its title", () => {
  test("keeps the name, plain or numbered, while the title reads the same", () => {
    expect(nameFitsTitle("golden-hour", "Golden hour", "photo")).toBe(true);
    expect(nameFitsTitle("golden-hour-3", "Golden Hour!", "photo")).toBe(true);
    expect(nameFitsTitle("photo-2", "", "photo")).toBe(true);
  });

  test("moves it when the title changed", () => {
    expect(nameFitsTitle("golden-hour", "Sunset", "photo")).toBe(false);
    expect(nameFitsTitle("golden-hour-1", "Golden hour", "photo")).toBe(false);
    expect(nameFitsTitle("golden-hour-02", "Golden hour", "photo")).toBe(false);
  });
});

describe("names in an address", () => {
  test("are the names the site makes, or a work's id", () => {
    expect(isWorkNameParam("seed-photo-1")).toBe(true);
    expect(isWorkNameParam("6745a1b2c3d4e5f6a7b8c9d0")).toBe(true);
    expect(isObjectIdHex("6745a1b2c3d4e5f6a7b8c9d0")).toBe(true);
    expect(isObjectIdHex("seed-photo-1")).toBe(false);
  });

  test("never anything else", () => {
    for (const bad of ["Seed", "a--b", "-a", "a-", "a b", "a/b", "%2e", "a".repeat(101), ""]) {
      expect(isWorkNameParam(bad)).toBe(false);
    }
  });

  test("leave out the words pages already use", () => {
    expect(isReservedName("videos")).toBe(true);
    expect(isReservedName("photos")).toBe(false);
  });
});

test("a work is a film, an artwork or a photo", () => {
  expect(workKindOf({ type: "embed", categories: ["videography"] })).toBe("film");
  expect(workKindOf({ type: "video", categories: ["nft"] })).toBe("film");
  expect(workKindOf({ type: "image", categories: ["nft"] })).toBe("artwork");
  expect(workKindOf({ type: "image", categories: ["nft", "photography"] })).toBe("photo");
  expect(workKindOf({ type: "image" })).toBe("photo");
});
