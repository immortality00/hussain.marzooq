import { nameFrom } from "./media-slug";

// Each exhibition city's address (DL1): /exhibition/<city>, which opens the homepage with that
// city's window open. Two cities with one name take their country too, then their place id.
// Runtime-agnostic.

type Place = { locationId: string; city: string; country: string };

export const exhibitionPath = (name: string) => `/exhibition/${name}`;

export function isExhibitionAddress(path: string): boolean {
  return /^\/exhibition\/[^/]+$/.test(path);
}

const countOf = (names: string[]) =>
  names.reduce((counts, name) => counts.set(name, (counts.get(name) ?? 0) + 1), new Map<string, number>());

/** Every city's name in its address, by place id. */
export function exhibitionNames(places: readonly Place[]): Map<string, string> {
  const plain = places.map((place) => nameFrom(place.city) || `place-${nameFrom(place.locationId)}`);
  const plainCounts = countOf(plain);
  const withCountry = places.map((place, index) =>
    (plainCounts.get(plain[index]) ?? 0) > 1 ? [plain[index], nameFrom(place.country)].filter(Boolean).join("-") : plain[index]
  );
  const countryCounts = countOf(withCountry);
  return new Map(
    places.map((place, index) => {
      const name = withCountry[index];
      return [place.locationId, (countryCounts.get(name) ?? 0) > 1 ? `${name}-${nameFrom(place.locationId)}` : name];
    })
  );
}

/** "Paris, France" — a city window's place line. */
export function placeOf(place: { city: string; country: string }): string {
  return [place.city, place.country].filter(Boolean).join(", ");
}

/** A city window's tab and page title. */
export function exhibitionTitle(place: { city: string; country: string }): string {
  return `Exhibitions in ${placeOf(place)}`;
}
