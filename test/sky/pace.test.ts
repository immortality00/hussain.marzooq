import { describe, expect, test } from "vitest";
import { askMark, choosePace, hourKey, hourOfMark, monthAhead } from "@/lib/sky/pace";

const HOUR = 60 * 60_000;
const NOW = Date.parse("2026-12-10T12:20:00Z");
/** The same number of marks in each of the last `count` hours (one mark is 100 questions). */
const steady = (marks: number, count = 9 * 24, now = NOW) => Object.fromEntries(Array.from({ length: count }, (_, i) => [hourKey(now - (i + 1) * HOUR), marks]));

describe("how often she asks", () => {
  test("a mark is kept under its hour", () => {
    expect(askMark(NOW, "abc")).toBe("asks/2026-12-10T12/abc");
    expect(hourOfMark(askMark(NOW, "abc"))).toBe("2026-12-10T12");
  });

  test("the month is what was asked and what is still to come at this rate", () => {
    expect(monthAhead(steady(1), NOW)).toBeCloseTo((9 * 24 + 21.486 * 24) * 100, -3);
    expect(monthAhead({}, NOW)).toBe(0);
    // Another month's hours don't count, the last day of a month doesn't look like a quiet one.
    expect(monthAhead(steady(10, 48, Date.parse("2027-01-01T02:00:00Z")), Date.parse("2027-01-01T02:00:00Z"))).toBeCloseTo(746 * 1000, -4);
    expect(monthAhead(steady(10, 6, Date.parse("2026-12-31T23:00:00Z")), Date.parse("2026-12-31T23:00:00Z"))).toBe(720_000);
  });

  test("room to spare: nothing changes", () => {
    expect(choosePace({ hours: steady(3), pace: 30, paceSince: 0 }, NOW)).toBe(30);
    expect(choosePace({ hours: {}, pace: 30, paceSince: 0 }, NOW)).toBe(30);
  });

  test("a steady month just under the limit isn't slowed at its end", () => {
    const end = Date.parse("2026-12-31T20:20:00Z");
    expect(choosePace({ hours: steady(10.5, 31 * 24, end), pace: 30, paceSince: 0 }, end)).toBe(30);
  });

  test("too many copies: one step slower, three hours to see, then another", () => {
    const hours = steady(40, 12);
    expect(choosePace({ hours, pace: 30, paceSince: 0 }, NOW)).toBe(60);
    expect(choosePace({ hours, pace: 60, paceSince: NOW - 2 * HOUR }, NOW)).toBe(60);
    expect(choosePace({ hours, pace: 60, paceSince: NOW - 3 * HOUR }, NOW)).toBe(180);
    expect(choosePace({ hours, pace: 1440, paceSince: 0 }, NOW)).toBe(1440);
  });

  test("faster again after a day, only when that leaves room", () => {
    expect(choosePace({ hours: steady(2), pace: 60, paceSince: NOW - 23 * HOUR }, NOW)).toBe(60);
    expect(choosePace({ hours: steady(2), pace: 60, paceSince: NOW - 24 * HOUR }, NOW)).toBe(30);
    expect(choosePace({ hours: steady(6), pace: 60, paceSince: NOW - 48 * HOUR }, NOW)).toBe(60);
  });

  test("a pace that isn't one of hers starts from the usual", () => {
    expect(choosePace({ hours: {}, pace: 7, paceSince: 0 }, NOW)).toBe(30);
  });
});
