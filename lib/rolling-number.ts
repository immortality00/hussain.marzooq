// The digit roll of RollingNumber (reel 03, "Roll, don't jump"), as plain numbers. Each column is a strip:
// a blank cell, then 0–9, then 0–9 again, so a count going up rolls past 9 into the second run instead of
// back down through every digit.

export const ROLL_MS = 520;
export const ROLL_STAGGER_MS = 100;
/** Past the new digit, in the direction of travel, before settling. */
export const ROLL_OVERSHOOT = "0.12em";
/** How far through the roll the overshoot peaks. */
export const ROLL_PEAK = 0.7;
/** The travel: the house ease-out. The settle back: the house ease-in-out. */
export const ROLL_TRAVEL_EASE = "cubic-bezier(0.23, 1, 0.32, 1)";
export const ROLL_SETTLE_EASE = "cubic-bezier(0.77, 0, 0.175, 1)";

export const BLANK_CELL = 0;

/** A digit's cell in its strip: run 0 is where every digit rests, run 1 is reached only by a roll. */
export const digitCell = (digit: number, run: 0 | 1 = 0) => 1 + run * 10 + digit;

export type DigitRoll = { fromCell: number; toCell: number; delayMs: number; up: boolean; entering: boolean };

export type RollColumn = { digit: number; roll: DigitRoll | null };

const digitsOf = (value: number) => String(Math.max(0, Math.trunc(value))).split("").map(Number);

/**
 * How each column of `to` (left to right) rolls from `from`. Columns line up from the right, ones with ones.
 * Unchanged columns don't move. Changed ones start ROLL_STAGGER_MS apart, the ones digit first, the way an
 * odometer carries. Counting up rolls the strip up (the new digit comes from below); counting down, down.
 * A column the number gains (9 → 10) rolls in from blank.
 */
export function rollPlan(from: number, to: number): RollColumn[] {
  const next = digitsOf(to);
  const previous = digitsOf(from);
  const up = to >= from;
  let order = 0;
  const columns: RollColumn[] = next.map((digit) => ({ digit, roll: null }));
  for (let place = 0; place < next.length; place += 1) {
    const index = next.length - 1 - place;
    const digit = next[index];
    const before = place < previous.length ? previous[previous.length - 1 - place] : null;
    if (before === digit) continue;
    const delayMs = order * ROLL_STAGGER_MS;
    order += 1;
    if (before === null) {
      columns[index].roll = { fromCell: BLANK_CELL, toCell: digitCell(digit), delayMs, up: true, entering: true };
    } else if (up) {
      const toCell = digit > before ? digitCell(digit) : digitCell(digit, 1);
      columns[index].roll = { fromCell: digitCell(before), toCell, delayMs, up: true, entering: false };
    } else {
      const fromCell = digit < before ? digitCell(before) : digitCell(before, 1);
      columns[index].roll = { fromCell, toCell: digitCell(digit), delayMs, up: false, entering: false };
    }
  }
  return columns;
}

/** Where a strip sits to show `cell` (each cell is one line tall). */
export const cellOffset = (cell: number) => (cell === 0 ? "0px" : `calc(${-cell} * 1lh)`);

/** The roll as keyframes for `translate` (and the fade-in of a column the number gains). */
export function rollKeyframes(roll: DigitRoll): Keyframe[] {
  const sign = roll.up ? "-" : "+";
  return [
    { translate: `0 ${cellOffset(roll.fromCell)}`, opacity: roll.entering ? 0 : 1, easing: ROLL_TRAVEL_EASE },
    { translate: `0 calc(${cellOffset(roll.toCell)} ${sign} ${ROLL_OVERSHOOT})`, opacity: 1, offset: ROLL_PEAK, easing: ROLL_SETTLE_EASE },
    { translate: `0 ${cellOffset(roll.toCell)}`, opacity: 1 },
  ];
}
