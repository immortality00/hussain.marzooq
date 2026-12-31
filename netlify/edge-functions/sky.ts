import { getStore } from "@netlify/blobs";
import { answerSky } from "../../lib/sky/answer.ts";
import { forecastAddress, hourOf, isFresh, readForecast, SKY_AGENT, type Forecast, type Hour } from "../../lib/sky/forecast.ts";
import { cellPlace, placeCell, skyPicture, type Place } from "../../lib/sky/message.ts";
import { askMark, COUNTED_ONE_IN } from "../../lib/sky/pace.ts";
import { isWorld, SKY_STORE, WORLD_KEY, type World } from "../../lib/sky/world.ts";

// https://hussain.art/sky/now.svg — the sky over whoever is looking at "Celestial Dance", "Happy New Year" or a later
// artwork that asks the same way, wherever it is shown.
// The answer is an empty picture whose size is the message (lib/sky/message.ts); every minted copy asks for it, so this
// address and its format stay as they are for good. Nothing about the visitor is kept: the place comes from the
// connection, or from the time zone she sends, and goes no further than half a degree. Weather that can't be had is a
// calm sky, never an error. Runs on Deno: imports name their files with the extension.

const WORLD_KEPT_MS = 4 * 60_000;
/** No file is looked for again sooner. */
const MISSING_KEPT_MS = 20_000;
/** The watch writes it every 10 minutes: an older one here is a copy this place of Netlify's kept too long. */
const WORLD_FRESH_MS = 15 * 60_000;
const FORECAST_TIMEOUT_MS = 2_500;
/** Under the shortest usual wait, so a reload asks nothing and the next question is always answered afresh. */
const ANSWER_KEPT_S = 14 * 60;

type EdgeContext = {
  geo?: { latitude?: number; longitude?: number };
  waitUntil?: (promise: Promise<unknown>) => void;
};

/** Work that goes on once the answer has left; what goes wrong in it is only logged. */
type Later = (work: () => Promise<unknown>) => void;

const store = () => getStore(SKY_STORE);
let kept: { world: World | null; readAt: number } = { world: null, readAt: 0 };

async function readFile(consistency: "eventual" | "strong"): Promise<World | null> {
  try {
    const file: unknown = await store().get(WORLD_KEY, { type: "json", consistency });
    return isWorld(file) ? file : null;
  } catch (error) {
    console.error(`[sky] the world's file can't be read (${consistency}):`, error);
    return null;
  }
}

const newer = (a: World | null, b: World | null) => (a && b ? (b.at > a.at ? b : a) : (a ?? b));

/** The world's file, read again after a few minutes; the last good one while it can't be. The quick read comes from a
 * copy near the visitor, which can be old or missing: then the store itself is asked. */
async function readWorld(now: number): Promise<World | null> {
  if (now - kept.readAt < (kept.world ? WORLD_KEPT_MS : MISSING_KEPT_MS)) return kept.world;
  const near = await readFile("eventual");
  const file = near && now - near.at < WORLD_FRESH_MS ? near : newer(near, await readFile("strong"));
  kept = { world: newer(kept.world, file), readAt: now };
  return kept.world;
}

/** MET Norway's forecast for the square a place is in, kept three hours for everyone there. */
async function readPlace(place: Place, now: number, later: Later): Promise<Hour | null> {
  const cell = placeCell(place);
  const key = `places/${cell}.json`;
  try {
    const old = (await store().get(key, { type: "json" })) as Forecast | null;
    if (isFresh(old, now)) return hourOf(old, now);
    const response = await fetch(forecastAddress(cellPlace(cell)), {
      headers: { "user-agent": SKY_AGENT, accept: "application/json" },
      signal: AbortSignal.timeout(FORECAST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`MET Norway answered ${response.status}`);
    const forecast: Forecast = { askedAt: now, hours: readForecast(await response.json(), now) };
    if (!forecast.hours.length) throw new Error("MET Norway's answer holds no hours");
    later(() => store().setJSON(key, forecast));
    return hourOf(forecast, now);
  } catch (error) {
    console.error("[sky] no forecast:", error instanceof Error ? error.message : error);
    return null;
  }
}

export default async function sky(request: Request, context: EdgeContext): Promise<Response> {
  const now = Date.now();
  const asked = new URL(request.url).searchParams;
  const later: Later = (work) => {
    const quiet = Promise.resolve().then(work).catch((error) => console.error("[sky] not kept:", error));
    context.waitUntil?.(quiet);
  };

  const { sky: answer, known, from, look } = await answerSky(
    { geo: context.geo, zone: asked.get("z"), offset: asked.get("o"), count: asked.get("n"), whose: asked.get("w") },
    { world: () => readWorld(now), forecast: (place) => readPlace(place, now, later) },
    now
  );
  if (Math.random() * COUNTED_ONE_IN < 1) later(() => store().set(askMark(now, crypto.randomUUID()), "1"));

  return new Response(skyPicture(answer), {
    headers: {
      "content-type": "image/svg+xml",
      "cache-control": known ? `private, max-age=${ANSWER_KEPT_S}` : "no-store",
      // A marketplace's page may load only pictures that allow it.
      "cross-origin-resource-policy": "cross-origin",
      "access-control-allow-origin": "*",
      "content-security-policy": "default-src 'none'",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
      // For whoever looks after her (the watch reads it): where this weather came from, what a person there saw of the sky,
      // and how old the world's file is.
      "x-sky-from": from,
      "x-sky-look": look === null ? "none" : `${Math.round(look * 8)}/8`,
      "x-sky-file-minutes": kept.world ? String(Math.round((now - kept.world.at) / 60_000)) : "none",
    },
  });
}

// At most 10 questions in 3 minutes from one connection; she waits at least 5 minutes between two. The plan allows two such
// rules, and this is the second (the first: netlify.toml). A wrong one doesn't fail the deploy: look in its log.
export const config = {
  path: "/sky/now.svg",
  method: "GET",
  rateLimit: { windowLimit: 10, windowSize: 180, aggregateBy: ["ip", "domain"] },
};
