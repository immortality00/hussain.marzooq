import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { readLooks, readObservers, streamFiles } from "@/lib/server/sky/observers";

// What people at weather stations see of the sky, as the US National Weather Service passes their reports on. The
// bulletins are real ones of 2026-12-31.

const NOW = Date.parse("2026-12-31T19:25:00Z");
const MIN = 60_000;
const EMIRATES = `####018000230####
SMUA01 OMAE 311800
AAXX 31184
41194 11960 60504 10224 20165 30164 40170 69901 70262 8603/ 333
    10266 59026 86364=
41196 11960 63603 10216 20153 30135 40177 69901 70262 8603/ 333
    10262 59026 86362=
41198 12560 22102 10230 20168 30119 40173 6///3 82500 333 10251
    59026 82630=
`;

describe("a bulletin", () => {
  test("says how many eighths of the sky a person saw covered, where, and when", () => {
    const at = Date.parse("2026-12-31T18:00:00Z");
    expect(readLooks(EMIRATES, NOW)).toEqual([
      { lat: 25.25, lon: 55.33, at, eighths: 6 },
      { lat: 25.33, lon: 55.52, at, eighths: 6 },
      { lat: 25.1, lon: 56.33, at, eighths: 2 },
    ]);
  });

  test("a sky hidden by fog or snow is a covered one", () => {
    expect(readLooks("SMXX01 OMAE 311800\nAAXX 31184\n41194 11/02 90000 10101 20100 8////=", NOW)).toMatchObject([{ eighths: 8 }]);
  });

  test("machines don't count: they don't see high clouds, nor do they name the kinds they find", () => {
    // The second group's second number: 1 to 3 a person, 4 to 7 a machine.
    expect(readLooks("AAXX 31184\n41194 16960 60504 10224 8603/=", NOW)).toEqual([]);
    // One that calls itself a person but names no kind of cloud, and the clear sky beside it.
    expect(readLooks("AAXX 31184\n41194 11960 60504 10224=\n41196 11960 03603 10216=", NOW)).toEqual([]);
    expect(readLooks("AAXX 31184\n41194 11960 60504 10224 8603/=\n41196 11960 03603 10216=", NOW)).toMatchObject([{ eighths: 6 }, { eighths: 0 }]);
    // What is named after "333" is something else.
    expect(readLooks("AAXX 31184\n41194 11960 60504 10224 333 86364=", NOW)).toEqual([]);
  });

  test("missing, unknown and broken reports are left out", () => {
    for (const text of ["", "AAXX 31184\n41194 NIL=", "AAXX 31184\n99999 11960 60504 8603/=", "AAXX 31184\n41194 11960 /0504 8603/=", "41194 11960 60504 8603/=", "<html>busy</html>", "AAXX 99999\n41194 11960 60504 8603/="]) expect(readLooks(text, NOW), text).toEqual([]);
  });

  test("is of the last four hours, also over the end of a month and of a year", () => {
    const report = "41194 11960 60504 8603/=";
    expect(readLooks(`AAXX 31154\n${report}`, NOW)).toHaveLength(0);
    expect(readLooks(`AAXX 31164\n${report}`, NOW)).toHaveLength(1);
    const newYear = Date.parse("2027-01-01T00:50:00Z");
    expect(readLooks(`AAXX 31214\n${report}`, newYear)).toMatchObject([{ at: Date.parse("2026-12-31T21:00:00Z") }]);
    expect(readLooks(`AAXX 01004\n${report}`, newYear)).toMatchObject([{ at: Date.parse("2027-01-01T00:00:00Z") }]);
    expect(readLooks(`AAXX 30184\n${report}`, NOW)).toEqual([]);
  });
});

const LIST = `total 17684
-rwxrwxr-x    1 7001     sshd           9991 Dec 31 19:25 sn.0078.txt
-rwxrwxr-x    1 7001     sshd         136631 Dec 31 19:20 sn.0077.txt
-rwxrwxr-x    1 7001     sshd          28665 Dec 31 18:30 sn.0067.txt
-rwxrwxr-x    1 7001     sshd         118012 Dec 31 15:20 sn.0029.txt
-rwxrwxr-x    1 7001     sshd          21070 Dec 31 19:25 ls-lt
`;

describe("the stream", () => {
  let answers: Record<string, string | Error>;
  beforeEach(() => {
    answers = { "ls-lt": LIST, "sn.0067.txt": EMIRATES, "sn.0077.txt": "", "sn.0078.txt": "" };
    vi.stubGlobal("fetch", vi.fn(async (address: string) => {
      const answer = answers[address.split("/").at(-1)!];
      if (answer instanceof Error) throw answer;
      return answer === undefined ? new Response("no such file", { status: 404 }) : new Response(answer);
    }));
  });
  afterEach(() => vi.unstubAllGlobals());
  const asked = () => vi.mocked(fetch).mock.calls.map(([address]) => String(address).split("/").at(-1));

  test("its list gives each file's time, in the right year", () => {
    expect(streamFiles(LIST, NOW).map(({ name, at }) => [name, new Date(at).toISOString()])).toEqual([
      ["sn.0029.txt", "2026-12-31T15:20:00.000Z"],
      ["sn.0067.txt", "2026-12-31T18:30:00.000Z"],
      ["sn.0077.txt", "2026-12-31T19:20:00.000Z"],
      ["sn.0078.txt", "2026-12-31T19:25:00.000Z"],
    ]);
    const after = streamFiles("x 1 Jan  1 00:05 sn.0134.txt\nx 1 Dec 31 23:55 sn.0132.txt", Date.parse("2027-01-01T00:06:00Z"));
    expect(after.map(({ at }) => new Date(at).toISOString())).toEqual(["2026-12-31T23:55:00.000Z", "2027-01-01T00:05:00.000Z"]);
  });

  test("the first run reads the last four hours, the next only what came since", async () => {
    const first = await readObservers(0, NOW);
    expect(first.looks).toHaveLength(3);
    expect(first.readTo).toBe(Date.parse("2026-12-31T19:25:00Z"));
    expect(asked()).toEqual(["ls-lt", "sn.0067.txt", "sn.0077.txt", "sn.0078.txt"]);
    vi.mocked(fetch).mockClear();
    await readObservers(first.readTo, NOW + 5 * MIN);
    expect(asked()).toEqual(["ls-lt", "sn.0077.txt", "sn.0078.txt"]);
  });

  test("a file that doesn't come is asked for again next time", async () => {
    answers["sn.0077.txt"] = new Error("timed out");
    const { looks, readTo } = await readObservers(0, NOW);
    expect(looks).toHaveLength(3);
    expect(readTo).toBe(Date.parse("2026-12-31T19:20:00Z"));
  });

  test("a service that is down or changed is said, not guessed", async () => {
    answers["ls-lt"] = "<html>moved</html>";
    await expect(readObservers(0, NOW)).rejects.toThrow("another list");
    delete answers["ls-lt"];
    await expect(readObservers(0, NOW)).rejects.toThrow("answered 404");
  });
});
