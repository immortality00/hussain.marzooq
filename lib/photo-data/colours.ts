import { ascii, startsWith } from "./bytes";
import { APP2, type Block } from "./jpeg";

const PROFILE = ascii("ICC_PROFILE\0");

/** Whether a photo's colours go beyond the web's own (sRGB), as an iPhone's and every export from Apple Photos do: it has a
 * colour profile, and not the web's. A profile says its name with one or two bytes a letter; Chrome calls the one it gives
 * a wide drawing "Display P3 Gamut with sRGB Transfer". */
export function hasWideColours(blocks: readonly Block[]): boolean {
  const profile = blocks
    .filter(({ marker, data }) => marker === APP2 && startsWith(data, PROFILE))
    .map(({ data }) => new TextDecoder("latin1").decode(data.subarray(PROFILE.length)))
    .join("")
    .replaceAll("\0", "");
  return profile.includes("Display P3") || (profile !== "" && !profile.includes("sRGB"));
}
