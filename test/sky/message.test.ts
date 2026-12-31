import { describe, expect, test } from "vitest";
import { decodeSky, encodeSky, KINDS, PACES, readSkyPicture, SKY_ADDRESS, skyPicture, type Sky } from "@/lib/sky/message";

// The message every minted copy of "Celestial Dance" and "Happy New Year" reads, with the same code. Their files can
// never change, so neither can this: the pictures below were read by that code when it was finished. If one of them
// fails, the site is wrong, not the test.

const PINNED: [Sky, { width: number; height: number }][] = [
  [{ lat: 25.5, lon: 55.5, kind: "sky", cloud: 0, wind: 2, windFrom: 90, flashes: 0, next: 15 }, { width: 6387592, height: 1081925 }],
  [{ lat: 51.5, lon: 0, kind: "drizzle", cloud: 1, wind: 4, windFrom: 225, flashes: 0, next: 30 }, { width: 11090521, height: 4998313 }],
  [{ lat: -4.5, lon: 15.5, kind: "storm", cloud: 0.8, wind: 1, windFrom: 0, flashes: 3, next: 60 }, { width: 14379512, height: 438544 }],
  [{ lat: -90, lon: -180, kind: "sky", cloud: 0, wind: 0, windFrom: 0, flashes: 0, next: 5 }, { width: 1814401, height: 3784705 }],
  [{ lat: 89.5, lon: 179.5, kind: "haze", cloud: 1, wind: 33, windFrom: 315, flashes: 3, next: 1440 }, { width: 259200, height: 540672 }],
];

describe("the message", () => {
  test("is what the artworks' files read, for good", () => {
    for (const [sky, size] of PINNED) {
      expect(encodeSky(sky)).toEqual(size);
      expect(decodeSky(size.width, size.height)).toEqual(sky);
    }
    expect(SKY_ADDRESS).toBe("https://hussain.art/sky/now.svg");
  });

  test("comes back whole for every kind, pace and corner of the world", () => {
    for (const kind of KINDS) {
      for (const next of PACES) {
        for (const [lat, lon] of [[-90, -180], [0, 0], [89.5, 179.5], [25.5, 55.5], [-34, 151]] as const) {
          const sky: Sky = { lat, lon, kind, next, cloud: 0.7, wind: 14, windFrom: 180, flashes: 2 };
          const { width, height } = encodeSky(sky);
          expect(decodeSky(width, height)).toEqual(sky);
        }
      }
    }
  });

  test("never asks a browser for a picture larger than it can measure (Firefox and Chrome: 17.8 million)", () => {
    for (let i = 0; i < 20_000; i++) {
      const r = (n: number) => Math.floor(Math.random() * n);
      const { width, height } = encodeSky({ lat: r(360) / 2 - 90, lon: r(720) / 2 - 180, kind: KINDS[r(12)]!, cloud: r(11) / 10, wind: r(40), windFrom: r(360), flashes: r(4), next: PACES[r(8)]! });
      expect(width).toBeLessThanOrEqual(15_811_200);
      expect(height).toBeLessThanOrEqual(5_947_392);
    }
  });

  test("values between its steps, or outside them, take the nearest", () => {
    const { width, height } = encodeSky({ lat: 95, lon: 180, kind: "rain", cloud: 1.4, wind: 60, windFrom: -20, flashes: 9, next: 40 });
    expect(decodeSky(width, height)).toEqual({ lat: 89.5, lon: -180, kind: "rain", cloud: 1, wind: 33, windFrom: 0, flashes: 3, next: 30 });
  });

  test("anything that isn't one of these pictures is no weather", () => {
    const { width, height } = encodeSky(PINNED[0]![0]);
    for (const [w, h] of [[1, 1], [0, 0], [300, 150], [1200, 630], [width + 1, height], [width, height + 1], [NaN, 5], [-1, -1], [1.5, 2], [1e12, 1e12]] as const) {
      expect(decodeSky(w, h), `${w}×${h}`).toBeNull();
    }
  });

  test("the picture is empty, and read back as text", () => {
    const [sky, size] = PINNED[2]!;
    expect(skyPicture(sky)).toBe(`<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}"/>`);
    expect(readSkyPicture(`${skyPicture(sky)}\n`)).toEqual(sky);
    for (const other of ["", "<html></html>", '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150"/>', `${skyPicture(sky)}<script/>`]) {
      expect(readSkyPicture(other)).toBeNull();
    }
  });
});
