import { SKY_AGENT } from "@/lib/sky/forecast";
import { placeCell } from "@/lib/sky/message";
import { readOpacities, type Opacities } from "./png";

// Where lightning is, as the Meteosat satellite over the Atlantic sees it: Europe, Africa, the Middle East, the Atlantic.
// EUMETSAT's public map picture of the flashes' area every 5 minutes (no key, no fee, no conditions; the credit is on
// the privacy page). One picture for everyone, so nobody's place is ever sent.

const EDGE = 65;
const SIZE = 1300;
const TIMEOUT_MS = 15_000;
const STEP_MS = 5 * 60_000;
/** The newest picture is about this old. */
const BEHIND_MS = 12 * 60_000;
const PICTURES = 3;
const LIT = 40;
/** How far round a square's middle lightning counts, in pixels of a tenth of a degree: about 33 km. */
const REACH = 3;

const pictureTime = (now: number, back: number) =>
  new Date((Math.floor((now - BEHIND_MS) / STEP_MS) - back) * STEP_MS).toISOString().replace(".000", "");

export const lightningAddress = (now: number, back: number) =>
  `https://view.eumetsat.int/geoserver/wms?service=WMS&version=1.1.1&request=GetMap&layers=mtg_fd:li_afa&srs=EPSG:4326&bbox=${-EDGE},${-EDGE},${EDGE},${EDGE}&width=${SIZE}&height=${SIZE}&format=image/png&transparent=true&styles=&time=${pictureTime(now, back)}`;

/** How much of a square's surroundings is lit: 1 some, 2 much, 3 a violent storm. */
const levelOf = (share: number) => (share > 0.5 ? 3 : share > 0.15 ? 2 : share > 0 ? 1 : 0);

/** The half-degree squares with lightning in any of the pictures: cell × 4 + how much. */
export function lightningSquares(pictures: Opacities[]): number[] {
  const squares: number[] = [];
  for (let lat = EDGE - 0.5; lat >= -EDGE + 0.5; lat -= 0.5) {
    for (let lon = -EDGE + 0.5; lon <= EDGE - 0.5; lon += 0.5) {
      const x = Math.round((lon + EDGE) * 10);
      const y = Math.round((EDGE - lat) * 10);
      let lit = 0;
      for (let row = y - REACH; row < y + REACH; row++) {
        for (let column = x - REACH; column < x + REACH; column++) {
          if (pictures.some(({ values }) => values[row * SIZE + column]! > LIT)) lit++;
        }
      }
      const level = levelOf(lit / (REACH * 2) ** 2);
      if (level) squares.push(placeCell({ lat, lon }) * 4 + level);
    }
  }
  return squares;
}

async function readPicture(address: string): Promise<Opacities> {
  const response = await fetch(address, { headers: { "user-agent": SKY_AGENT }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || !type.startsWith("image/png")) throw new Error(`the satellite's picture service answered ${response.status} ${type}`);
  const picture = readOpacities(Buffer.from(await response.arrayBuffer()));
  if (picture.width !== SIZE || picture.height !== SIZE) throw new Error("the satellite's picture has another size");
  return picture;
}

/** The last 15 minutes' lightning, from whichever of the three pictures came. */
export async function readLightning(now: number): Promise<number[]> {
  const answers = await Promise.allSettled(Array.from({ length: PICTURES }, (_, back) => readPicture(lightningAddress(now, back))));
  const pictures = answers.flatMap((answer) => (answer.status === "fulfilled" ? [answer.value] : []));
  const failed = answers.find((answer) => answer.status === "rejected");
  if (!pictures.length) throw failed?.reason ?? new Error("no picture");
  return lightningSquares(pictures);
}
