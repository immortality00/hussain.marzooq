import { describe, expect, test } from "vitest";
import { timerText } from "@/lib/nft/time-left";

const NOW = Date.parse("2026-11-30T12:00:00Z");
const at = (iso: string) => timerText(iso, NOW);

describe("timerText", () => {
  test("a running timer with seconds, days in front once there is a whole one", () => {
    expect(at("2026-12-02T16:30:05Z")).toBe("2d 04:30:05");
    expect(at("2026-12-02T12:00:00Z")).toBe("2d 00:00:00");
    expect(at("2026-11-30T15:12:30Z")).toBe("03:12:30");
    expect(at("2026-11-30T12:12:00Z")).toBe("00:12:00");
    expect(at("2026-11-30T12:00:45Z")).toBe("00:00:45");
    // A part of a second still counts as one, so the last second reads 00:00:01, never 00:00:00.
    expect(timerText("2026-11-30T12:00:01Z", NOW - 200)).toBe("00:00:02");
    expect(timerText("2026-11-30T12:00:01Z", NOW + 500)).toBe("00:00:01");
  });

  test("nothing once it has passed, or for no moment", () => {
    expect(at("2026-11-30T12:00:00Z")).toBeNull();
    expect(at("2026-11-30T11:00:00Z")).toBeNull();
    expect(timerText(null, NOW)).toBeNull();
    expect(at("not a date")).toBeNull();
  });
});
