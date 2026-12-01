import { describe, expect, test } from "vitest";
import {
  BLANK_CELL,
  cellOffset,
  digitCell,
  rollKeyframes,
  rollPlan,
  ROLL_OVERSHOOT,
  ROLL_PEAK,
  ROLL_SETTLE_EASE,
  ROLL_STAGGER_MS,
  ROLL_TRAVEL_EASE,
} from "@/lib/rolling-number";

const rolls = (from: number, to: number) => rollPlan(from, to).map((column) => column.roll);

describe("rollPlan", () => {
  test("one digit up: it rolls up one cell, at once", () => {
    expect(rolls(7, 8)).toEqual([{ fromCell: digitCell(7), toCell: digitCell(8), delayMs: 0, up: true, entering: false }]);
  });

  test("the same number: nothing moves", () => {
    expect(rolls(12, 12)).toEqual([null, null]);
  });

  test("19 → 20: the ones roll past 9 into the second run first, the tens 100 ms later", () => {
    expect(rolls(19, 20)).toEqual([
      { fromCell: digitCell(1), toCell: digitCell(2), delayMs: ROLL_STAGGER_MS, up: true, entering: false },
      { fromCell: digitCell(9), toCell: digitCell(0, 1), delayMs: 0, up: true, entering: false },
    ]);
  });

  test("9 → 10: a new leading digit rolls in from blank, after the ones", () => {
    expect(rolls(9, 10)).toEqual([
      { fromCell: BLANK_CELL, toCell: digitCell(1), delayMs: ROLL_STAGGER_MS, up: true, entering: true },
      { fromCell: digitCell(9), toCell: digitCell(0, 1), delayMs: 0, up: true, entering: false },
    ]);
  });

  test("99 → 100: changed digits start 100 ms apart, ones first", () => {
    expect(rolls(99, 100).map((roll) => roll?.delayMs)).toEqual([200, 100, 0]);
  });

  test("a jump of several copies still rolls forward, never back through the digits", () => {
    expect(rolls(7, 12)[1]).toMatchObject({ fromCell: digitCell(7), toCell: digitCell(2, 1), up: true });
  });

  test("counting down rolls down, borrowing from the second run", () => {
    expect(rolls(20, 19)).toEqual([
      { fromCell: digitCell(2), toCell: digitCell(1), delayMs: ROLL_STAGGER_MS, up: false, entering: false },
      { fromCell: digitCell(0, 1), toCell: digitCell(9), delayMs: 0, up: false, entering: false },
    ]);
  });

  test("an unchanged column keeps still while the others roll, and its place in the stagger isn't taken", () => {
    expect(rolls(107, 108)).toEqual([null, null, expect.objectContaining({ delayMs: 0 })]);
    expect(rolls(1_207, 1_310).map((roll) => roll?.delayMs ?? null)).toEqual([null, 200, 100, 0]);
  });
});

describe("rollKeyframes", () => {
  test("travels past the new digit on the house ease-out, then settles back on the ease-in-out", () => {
    const frames = rollKeyframes({ fromCell: digitCell(7), toCell: digitCell(8), delayMs: 0, up: true, entering: false });
    expect(frames).toEqual([
      { translate: `0 ${cellOffset(8)}`, opacity: 1, easing: ROLL_TRAVEL_EASE },
      { translate: `0 calc(${cellOffset(9)} - ${ROLL_OVERSHOOT})`, opacity: 1, offset: ROLL_PEAK, easing: ROLL_SETTLE_EASE },
      { translate: `0 ${cellOffset(9)}`, opacity: 1 },
    ]);
    expect(ROLL_TRAVEL_EASE).toBe("cubic-bezier(0.23, 1, 0.32, 1)");
    expect(ROLL_SETTLE_EASE).toBe("cubic-bezier(0.77, 0, 0.175, 1)");
  });

  test("down overshoots downwards; a new column fades in as it rolls", () => {
    expect(rollKeyframes({ fromCell: 3, toCell: 2, delayMs: 0, up: false, entering: false })[1].translate).toBe(
      `0 calc(${cellOffset(2)} + ${ROLL_OVERSHOOT})`
    );
    expect(rollKeyframes({ fromCell: BLANK_CELL, toCell: 2, delayMs: 0, up: true, entering: true })[0]).toMatchObject({ translate: "0 0px", opacity: 0 });
  });
});
