import { describe, expect, test } from "vitest";
import { exhibitionNames, exhibitionPath, exhibitionTitle, isExhibitionAddress, placeOf } from "@/lib/exhibition-address";

const place = (locationId: string, city: string, country: string) => ({ locationId, city, country });

describe("an exhibition city's address", () => {
  test("is the city's name", () => {
    const names = exhibitionNames([place("2759794", "Amsterdam", "NL"), place("1273294", "Delhi", "IN")]);
    expect(names.get("2759794")).toBe("amsterdam");
    expect(exhibitionPath(names.get("1273294")!)).toBe("/exhibition/delhi");
  });

  test("takes the country when two cities share a name, then the place id", () => {
    const names = exhibitionNames([
      place("1", "Valencia", "Spain"),
      place("2", "Valencia", "Venezuela"),
      place("3", "Springfield", "US"),
      place("4", "Springfield", "US"),
      place("5", "São Paulo", "Brazil"),
    ]);
    expect(names.get("1")).toBe("valencia-spain");
    expect(names.get("2")).toBe("valencia-venezuela");
    expect(names.get("3")).toBe("springfield-us-3");
    expect(names.get("4")).toBe("springfield-us-4");
    expect(names.get("5")).toBe("sao-paulo");
  });

  test("a city with no Latin letters is named by its place id", () => {
    expect(exhibitionNames([place("292223", "دبي", "AE")]).get("292223")).toBe("place-292223");
  });

  test("is told apart from any other address", () => {
    expect(isExhibitionAddress("/exhibition/paris")).toBe(true);
    expect(isExhibitionAddress("/exhibition")).toBe(false);
    expect(isExhibitionAddress("/exhibition/paris/more")).toBe(false);
    expect(isExhibitionAddress("/photography/paris")).toBe(false);
  });

  test("its window is titled by its place", () => {
    expect(placeOf(place("1", "Paris", "France"))).toBe("Paris, France");
    expect(exhibitionTitle(place("1", "Paris", ""))).toBe("Exhibitions in Paris");
  });
});
