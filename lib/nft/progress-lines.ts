// What the progress view says under each step while a mint or a purchase runs (Hussain, NFT3c Gate 2: "show some
// relative and fun messages until the process finish .. more options that change randomly for every
// transaction"). The plain words for the step stay above them; these rotate below, in a new order every time.

export type LinePool = "upload" | "metadata" | "wallet" | "chain" | "save" | "list" | "check" | "deliver";

export const PROGRESS_LINES: Record<LinePool, readonly string[]> = {
  upload: [
    "The original leaves the studio. Full resolution.",
    "Pinning the negative where it can't be lost.",
    "Every pixel travels. None stay behind.",
    "Sending the master to the archive.",
    "Full resolution. No shortcuts.",
    "Out of the camera, into the archive.",
    "Grain, light, all of it. Nothing compressed.",
  ],
  metadata: [
    "Writing the certificate.",
    "Title, date, licence. The paperwork of permanence.",
    "Signing the back of the print.",
    "Your statement goes first.",
    "Every detail in writing. It stays as written.",
    "The record, worded once.",
  ],
  wallet: [
    "Your wallet has the floor.",
    "Nothing moves until you approve.",
    "The signature is yours to give.",
    "Waiting on your yes.",
    "Your key, your call.",
  ],
  chain: [
    "The bakers are on it.",
    "Written in ink, not pencil.",
    "One block to carry it. Two to keep it.",
    "The chain doesn't rush. It doesn't forget, either.",
    "Waiting for the next block. Hold still.",
    "Long exposure. Don't touch the tripod.",
    "Thousands of nodes. One record.",
    "Permanence takes a few seconds.",
  ],
  save: ["Filing it with the rest of the work.", "Adding it to the archive.", "Framing it for the site."],
  list: [
    "Hanging it on the wall.",
    "Lights on. Doors open.",
    "Writing the wall label.",
    "Setting the price beside the frame.",
  ],
  check: [
    "Checking the price hasn't moved.",
    "Reading the sale straight from the chain.",
    "Counting what's left.",
    "Checking the wall label.",
  ],
  deliver: [
    "Your copy is on its way.",
    "Wrapping it for the trip.",
    "Clearing a space on your wall.",
    "Signing it over to you.",
    "The bakers are on it.",
    "Written in ink, not pencil.",
    "Long exposure. Don't touch the tripod.",
  ],
};

const POOLS = Object.keys(PROGRESS_LINES) as LinePool[];

/** How long each line stays before the next. */
export const PROGRESS_LINE_MS = 3200;

/** A transaction's seed: drawn once when it starts (in the event that starts it), so every render after is pure. */
export const newProgressSeed = () => Math.random();

/** A small seeded random (mulberry32): one seed, one order. */
function seeded(seed: number) {
  let state = Math.floor((seed % 1) * 2 ** 32) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** The pool's lines in this transaction's order — every pool shuffled its own way. */
export function linesInOrder(pool: LinePool, seed: number): string[] {
  const lines = [...PROGRESS_LINES[pool]];
  const random = seeded(seed + (POOLS.indexOf(pool) + 1) * 0.6180339887);
  for (let i = lines.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [lines[i], lines[j]] = [lines[j], lines[i]];
  }
  return lines;
}
