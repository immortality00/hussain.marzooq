import { describe, expect, test } from "vitest";
import { cut, dubaiDay, PUSH_BODY_MAX, several, wholeSentences } from "@/lib/watch-message";

// How much of a message the phone and the Alerts screen show: never a sentence cut in the middle, and never one of
// several things lost behind another.

const FIRST = "One of your wallets voted for it, and the other didn't object for 48 hours.";
const SECOND = "Didn't add it yourself? Remove it now in Collections → Contracts → Minters.";
const THIRD = "The contract is KT1RJ6P…dxton, which calls itself “Old offers” and was made by your admin wallet on 23 Nov 2026.";

describe("an alert's line", () => {
  test("whole sentences while they fit; a question keeps what follows it", () => {
    expect(wholeSentences(`${FIRST} ${SECOND} ${THIRD}`)).toBe(`${FIRST} ${SECOND}`);
    expect(wholeSentences(`${FIRST} ${SECOND} ${THIRD}`, FIRST.length + 30)).toBe(FIRST);
    expect(wholeSentences(FIRST)).toBe(FIRST);
  });

  test("an amount's point ends no sentence, and a first sentence too long is cut at a word", () => {
    expect(wholeSentences("It holds 0.42 XTZ and needs more. Send it some.", 40)).toBe("It holds 0.42 XTZ and needs more.");
    expect(wholeSentences("word ".repeat(60).trim(), 50)).toBe(cut("word ".repeat(60), 50));
  });
});

describe("several things in one message", () => {
  test("all of it when it fits; else each one by its title", () => {
    const short = [{ title: "A", said: "A. One." }, { title: "B", said: "B. Two." }];
    expect(several(short)).toBe("A. One. B. Two.");
    const long = [{ title: "First thing", said: "x".repeat(PUSH_BODY_MAX) }, { title: "Second thing", said: "y" }];
    expect(several(long)).toBe("First thing. Second thing. Open this to see what each one means.");
  });
});

test("a day as it is in Dubai", () => {
  expect(dubaiDay("2026-12-23T21:30:00Z")).toBe("24 Dec 2026");
});
