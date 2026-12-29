import { crc32, deflateSync } from "node:zlib";
import { afterEach, describe, expect, test, vi } from "vitest";
import { lightningAddress, lightningSquares, readLightning } from "@/lib/server/sky/lightning";
import { readOpacities } from "@/lib/server/sky/png";
import { cellPlace, placeCell } from "@/lib/sky/message";

const NOW = Date.parse("2026-12-29T17:33:00Z");

const chunk = (name: string, body: Buffer) => {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(body.length);
  const named = Buffer.concat([Buffer.from(name, "latin1"), body]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(named));
  return Buffer.concat([head, named, tail]);
};

/** A PNG from its raw rows (each with its filter byte in front). */
function png(width: number, height: number, depth: number, type: number, rows: Buffer, extra: Buffer[] = []) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = depth;
  head[9] = type;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), ...extra, chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

afterEach(() => vi.unstubAllGlobals());

describe("how opaque a picture is", () => {
  test("colour with opacity, through every row filter", () => {
    // Two pixels a row, opacities 10 and 200, written with filters none, sub, up, average and Paeth.
    const plain = [1, 2, 3, 10, 4, 5, 6, 200];
    const rows: number[][] = [];
    const paeth = (a: number, b: number, c: number) => { const p = a + b - c, x = Math.abs(p - a), y = Math.abs(p - b), z = Math.abs(p - c); return x <= y && x <= z ? a : y <= z ? b : c; };
    for (let filter = 0; filter < 5; filter++) {
      rows.push([filter, ...plain.map((value, i) => {
        const left = i >= 4 ? plain[i - 4]! : 0, up = filter ? plain[i]! : 0, corner = filter && i >= 4 ? plain[i - 4]! : 0;
        return (value - [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter]!) & 255;
      })]);
    }
    expect([...readOpacities(png(2, 5, 8, 6, Buffer.from(rows.flat()))).values]).toEqual(Array.from({ length: 5 }, () => [10, 200]).flat());
  });

  test("a palette's own opacities, four pixels to a byte", () => {
    const rows = Buffer.from([0, 0b00011011, 0, 0b11000000]);
    expect([...readOpacities(png(4, 2, 2, 3, rows, [chunk("PLTE", Buffer.alloc(12)), chunk("tRNS", Buffer.from([0, 90, 255]))])).values]).toEqual([0, 90, 255, 255, 255, 0, 0, 0]);
  });

  test("anything else is refused: no picture, a cut one, one too large, one that unpacks to more", () => {
    expect(() => readOpacities(Buffer.from("<ServiceException/>".padEnd(60)))).toThrow("not a PNG");
    expect(() => readOpacities(png(2, 5, 8, 6, Buffer.alloc(9)))).toThrow("broken");
    expect(() => readOpacities(png(2, 1, 8, 6, Buffer.alloc(50_000)))).toThrow();
    expect(() => readOpacities(png(60_000, 60_000, 8, 6, Buffer.alloc(9)))).toThrow("another kind");
    expect(() => readOpacities(png(2, 1, 16, 6, Buffer.alloc(17)))).toThrow("another kind");
  });
});

const SIZE = 1300;
const sky = (...spots: { lat: number; lon: number; reach: number }[]) => {
  const values = new Uint8Array(SIZE * SIZE);
  for (const { lat, lon, reach } of spots) {
    const x = Math.round((lon + 65) * 10), y = Math.round((65 - lat) * 10);
    for (let row = y - reach; row < y + reach; row++) for (let column = x - reach; column < x + reach; column++) values[row * SIZE + column] = 255;
  }
  return { width: SIZE, height: SIZE, values };
};
const found = (squares: number[]) => new Map(squares.map((value) => [Math.floor(value / 4), value % 4]));

describe("where lightning is", () => {
  test("a flash belongs to the squares within about 33 km, more of it to the one it covers", () => {
    const squares = found(lightningSquares([sky({ lat: 9, lon: 7.5, reach: 3 }, { lat: -33.5, lon: 18.5, reach: 1 })]));
    expect(squares.get(placeCell({ lat: 9, lon: 7.5 }))).toBe(3);
    expect(squares.get(placeCell({ lat: -33.5, lon: 18.5 }))).toBe(1);
    expect(squares.get(placeCell({ lat: 10, lon: 7.5 }))).toBeUndefined();
    expect([...squares.keys()].every((cell) => Math.abs(cellPlace(cell).lat) < 65)).toBe(true);
  });

  test("pictures of different minutes add up; an empty sky has no squares", () => {
    const squares = found(lightningSquares([sky({ lat: 9, lon: 7.5, reach: 1 }), sky({ lat: 40, lon: 20, reach: 1 })]));
    expect([squares.get(placeCell({ lat: 9, lon: 7.5 })), squares.get(placeCell({ lat: 40, lon: 20 }))]).toEqual([1, 1]);
    expect(lightningSquares([sky()])).toEqual([]);
  });

  test("the newest picture asked for is about 12 minutes old, on a five-minute step", () => {
    expect([0, 1, 2].map((back) => /time=([^&]+)/.exec(lightningAddress(NOW, back))![1])).toEqual(["2026-12-29T17:20:00Z", "2026-12-29T17:15:00Z", "2026-12-29T17:10:00Z"]);
  });

  test("one picture of three is enough; none is an error", async () => {
    const rows = Buffer.alloc((SIZE + 1) * SIZE);
    const picture = png(SIZE, SIZE, 8, 3, rows, [chunk("PLTE", Buffer.alloc(3)), chunk("tRNS", Buffer.from([0]))]);
    let answered = 0;
    vi.stubGlobal("fetch", vi.fn(async () => (answered++ === 1 ? new Response(new Uint8Array(picture), { headers: { "content-type": "image/png" } }) : new Response("<ServiceExceptionReport/>", { headers: { "content-type": "application/vnd.ogc.se_xml" } }))));
    expect(await readLightning(NOW)).toEqual([]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("busy", { status: 503 })));
    await expect(readLightning(NOW)).rejects.toThrow("answered 503");
  });
});
