import { describe, expect, test } from "vitest";
import { SPAM_TRAP_FIELD, trapFilled } from "@/lib/spam-trap";

describe("trapFilled", () => {
  test.each([
    [{}, false],
    [{ [SPAM_TRAP_FIELD]: "" }, false],
    [{ [SPAM_TRAP_FIELD]: "   " }, false],
    [{ [SPAM_TRAP_FIELD]: null }, false],
    [{ [SPAM_TRAP_FIELD]: "https://spam.example" }, true],
    [{ [SPAM_TRAP_FIELD]: 1 }, true],
    [{ [SPAM_TRAP_FIELD]: { a: 1 } }, true],
    [{ website: "spam.example" }, true],
    [{ website: "" }, false],
  ])("%j → %s", (body, filled) => {
    expect(trapFilled(body)).toBe(filled);
  });
});
