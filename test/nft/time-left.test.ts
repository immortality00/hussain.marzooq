import { describe, expect, test } from "vitest";
import { timeLeft } from "@/lib/nft/time-left";

const NOW = Date.parse("2026-11-30T12:00:00Z");
const at = (iso: string) => timeLeft(iso, NOW);

describe("timeLeft", () => {
  test("short, largest units first", () => {
    expect(at("2026-12-02T16:30:00Z")).toBe("2d 4h");
    expect(at("2026-12-02T12:00:00Z")).toBe("2d");
    expect(at("2026-11-30T15:12:30Z")).toBe("3h 12m");
    expect(at("2026-11-30T15:00:00Z")).toBe("3h");
    expect(at("2026-11-30T12:12:00Z")).toBe("12m");
    expect(at("2026-11-30T12:00:45Z")).toBe("45s");
  });

  test("nothing once it has passed, or for no moment", () => {
    expect(at("2026-11-30T12:00:00Z")).toBeNull();
    expect(at("2026-11-30T11:00:00Z")).toBeNull();
    expect(timeLeft(null, NOW)).toBeNull();
    expect(at("not a date")).toBeNull();
  });
});
