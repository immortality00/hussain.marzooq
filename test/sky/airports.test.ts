import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, test, vi } from "vitest";
import { coverOf, csvCells, readAirports, readReports, weatherOf } from "@/lib/server/sky/airports";

const NOW = Date.parse("2026-12-29T17:30:00Z");
const HEAD =
  "raw_text,station_id,observation_time,latitude,longitude,temp_c,dewpoint_c,wind_dir_degrees,wind_speed_kt,wind_gust_kt,visibility_statute_mi,wx_string,sky_cover,cloud_base_ft_agl,sky_cover,cloud_base_ft_agl";
const file = (...lines: string[]) => [HEAD, ...lines, ""].join("\n");
const words = (text: string, more = {}) => weatherOf(text, { miles: 3, celsius: 15, wind: 3, ...more });

afterEach(() => vi.unstubAllGlobals());

describe("a report's weather words", () => {
  test.each([
    ["", "sky"], ["BR", "sky"], ["-RA", "drizzle"], ["-SHRA", "drizzle"], ["-RA BR", "drizzle"], ["RA", "rain"], ["SHRA", "rain"], ["+RA", "downpour"], ["+SHRA", "downpour"],
    ["DZ", "drizzle"], ["-DZ", "drizzle"], ["-DZ FG", "fog"], ["-SN", "snow"], ["SHSN", "snow"], ["SG", "snow"], ["+SN", "blizzard"], ["BLSN", "blizzard"], ["-SN BLSN", "blizzard"],
    ["-RASN", "sleet"], ["PL", "sleet"], ["-FZRA", "sleet"], ["FZDZ", "sleet"], ["FG", "fog"], ["FZFG", "fog"], ["BCFG", "sky"], ["MIFG", "sky"], ["VCFG", "sky"], ["VCSH", "sky"], ["DRSN", "sky"],
    ["HZ", "haze"], ["FU", "haze"], ["VCHZ", "sky"], ["DU", "dust"], ["BLDU", "dust"], ["+SS", "dust"], ["DS", "dust"], ["DRSA", "haze"], ["RA BLSA", "rain"], ["IC", "sky"],
  ])("%s → %s", (text, kind) => expect(words(text)).toEqual({ kind, flashes: 0 }));

  test("thunder: over the airport with rain, dry, or only in sight", () => {
    expect(words("TSRA")).toEqual({ kind: "storm", flashes: 2 });
    expect(words("+TSRA BR")).toEqual({ kind: "storm", flashes: 3 });
    expect(words("TS")).toEqual({ kind: "drystorm", flashes: 2 });
    expect(words("VCTS")).toEqual({ kind: "drystorm", flashes: 1 });
    expect(words("VCTS -RA")).toEqual({ kind: "storm", flashes: 1 });
  });

  test("what the station couldn't name follows the cold; mist counts as fog when it is thick; strong wind makes a blizzard", () => {
    expect(words("UP", { celsius: -2 }).kind).toBe("snow");
    expect(words("UP", { celsius: 6 }).kind).toBe("drizzle");
    expect(words("BR", { miles: 0.75 }).kind).toBe("fog");
    expect(words("-SN", { wind: 15 }).kind).toBe("blizzard");
  });
});

describe("the cloud cover", () => {
  test("is the thickest layer, clear when the report says so, unknown when it says nothing", () => {
    expect(coverOf(["FEW", "BKN", ""], "")).toBe(0.75);
    expect(coverOf(["OVX", ""], "")).toBe(1);
    expect(coverOf(["", ""], "METAR LSGS 291720Z AUTO 08003KT CAVOK 04/M00 Q1025")).toBe(0);
    expect(coverOf(["", ""], "METAR KMVH 291720Z AUTO 32004KT 10SM CLR 04/M11")).toBe(0);
    expect(coverOf(["", ""], "METAR XXXX 291720Z AUTO 32004KT ////// 04/M11 RMK CLR")).toBeNull();
  });
});

describe("the airports' file", () => {
  test("a comma inside the quoted report splits nothing", () => {
    expect(csvCells('"METAR A, B",OMDB,1')).toEqual(["METAR A, B", "OMDB", "1"]);
  });

  test("gives each airport's newest report of the last two hours", () => {
    const reports = readReports(
      file(
        '"METAR OMDB 291700Z 09004KT 5000 HZ NSC 21/15 Q1019 NOSIG",OMDB,2026-12-29T17:00:00.000Z,25.25,55.36,21,15,90,4,,3.1,HZ,,,,',
        '"METAR OMDB 291600Z 09004KT 9999 NSC 22/15 Q1019",OMDB,2026-12-29T16:00:00.000Z,25.25,55.36,22,15,90,4,,6+,,,,,',
        '"METAR EGLL 291720Z 22008KT -RA BKN012 OVC020",EGLL,2026-12-29T17:20:00.000Z,51.47,-0.46,9,8,220,8,,6+,-RA,BKN,1200,OVC,2000',
        '"METAR OLD 291500Z",OLDD,2026-12-29T15:00:00.000Z,10,10,20,10,90,4,,6+,,FEW,2000,,',
        '"METAR AUTO 291720Z AUTO 32004KT ////// 04/M11",AUTX,2026-12-29T17:20:00.000Z,11,11,4,-11,320,4,,6+,,,,,',
        '"METAR BAD",BADD,2026-12-29T17:20:00.000Z,,,4,-11,320,4,,6+,,FEW,2000,,',
        '"METAR AHEAD",AHED,2026-12-29T19:00:00.000Z,12,12,4,-11,320,4,,6+,,FEW,2000,,',
        '"METAR VRB VCTS NCD",VRBB,2026-12-29T17:10:00.000Z,13,13,24,-11,,2,,6+,VCTS,,,,'
      ),
      NOW
    );
    expect(reports).toHaveLength(3);
    expect(reports[0]).toEqual({ lat: 25.25, lon: 55.36, at: Date.parse("2026-12-29T17:00:00Z"), kind: "haze", cloud: 0, wind: 4 * 0.514444, windFrom: 90, flashes: 0 });
    expect(reports[1]).toMatchObject({ kind: "drizzle", cloud: 1, windFrom: 220 });
    // Thunder without a counted cloud still has one; a wind with no direction comes from the north.
    expect(reports[2]).toMatchObject({ kind: "drystorm", cloud: 0.6, windFrom: 0, flashes: 1 });
  });

  test("a file of another form is refused, not misread", () => {
    expect(() => readReports("<html>busy</html>", NOW)).toThrow("another form");
    expect(() => readReports("raw_text,station_id\nx,y", NOW)).toThrow("other columns");
  });

  test("is read whole from the weather service; a refusal, or a nearly empty one, is an error", async () => {
    const line = (i: number) => `"METAR X CLR",A${i},2026-12-29T17:20:00.000Z,${(i % 90) + 0.5},${i % 170},20,10,90,4,,6+,,,,,`;
    const answer = (count: number, status = 200) =>
      vi.stubGlobal("fetch", vi.fn(async () => new Response(gzipSync(file(...Array.from({ length: count }, (_, i) => line(i)))), { status })));
    answer(600);
    expect(await readAirports(NOW)).toHaveLength(600);
    answer(20);
    await expect(readAirports(NOW)).rejects.toThrow("only 20 fresh reports");
    answer(600, 503);
    await expect(readAirports(NOW)).rejects.toThrow("answered 503");
  });
});
