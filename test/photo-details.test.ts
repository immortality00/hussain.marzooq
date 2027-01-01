import { describe, expect, test } from "vitest";
import { earlierAfter, namesHim, NO_PHOTO_DETAILS, photoAddresses, photoDetailsForSave, startingPhotoDetails, storedPhotoDetails, wantedRightsLink, type PhotoDetails } from "@/lib/photo-details";
import { DEFAULT_SEARCH_PROFILE } from "@/lib/seo/search-profile";

const saved = (input: Record<string, unknown>) => {
  const result = photoDetailsForSave({ name: "Hussain Marzooq", ...input });
  if (!result.ok) throw new Error(result.error);
  return result.value;
};
const refused = (input: unknown) => {
  const result = photoDetailsForSave(input);
  return result.ok ? null : result.error;
};
const details = (extra: Partial<PhotoDetails> = {}): PhotoDetails => ({ ...NO_PHOTO_DETAILS, name: "Hussain Marzooq", updatedAt: "2027-01-01T00:00:00.000Z", ...extra });

describe("what is saved", () => {
  test("is tidied: one line, a full web address, the Instagram name alone", () => {
    expect(saved({ copyright: "  Hussain Marzooq\r\n all rights  ", website: "hussain.art/", instagram: "@by.Hussain.Art" })).toMatchObject({
      copyright: "Hussain Marzooq all rights",
      website: "https://hussain.art",
      instagram: "by.Hussain.Art",
    });
    expect(saved({ instagram: "https://www.instagram.com/by.Hussain.Art/" }).instagram).toBe("by.Hussain.Art");
  });

  test("anything else in the body is dropped, and a field that isn't text counts as blank", () => {
    const value = saved({ email: { $gt: "" }, earlier: { name: ["x"] }, _id: "other", city: 7 });
    expect(Object.keys(value)).toEqual(["name", "jobTitle", "copyright", "usageTerms", "website", "instagram", "email", "phone", "city", "country"]);
    expect([value.email, value.city]).toEqual(["", ""]);
  });

  test("is refused with the field and the reason", () => {
    expect(refused({ name: " " })).toBe("Name is missing.");
    expect(refused(null)).toBe("Name is missing.");
    expect(refused({ name: "H", website: "hussain" })).toBe("Website isn't a web address.");
    expect(refused({ name: "H", website: "javascript:alert(1)" })).toBe("Website isn't a web address.");
    expect(refused({ name: "H", instagram: "two words" })).toBe("Instagram: Instagram usernames cannot contain spaces.");
    expect(refused({ name: "H", email: "nope" })).toBe("Email isn't a valid address.");
    expect(refused({ name: "H", phone: "call me" })).toBe("Phone isn't a valid number.");
    expect(refused({ name: "H", city: "x".repeat(201) })).toBe("City is over 200 characters.");
    expect(refused({ name: "H", usageTerms: "x".repeat(1001) })).toBe("Usage terms is over 1000 characters.");
  });
});

describe("what each field said before", () => {
  test("is kept, newest first, without repeats or what it says now", () => {
    const first = details({ website: "https://old.example.com", earlier: { website: ["https://older.example.com"] } });
    const earlier = earlierAfter(first, { ...first, website: "https://hussain.art" });
    expect(earlier).toEqual({ website: ["https://old.example.com", "https://older.example.com"] });
    expect(earlierAfter(details({ website: "https://hussain.art", earlier }), { ...first, website: "https://old.example.com" }).website).toEqual(["https://hussain.art", "https://older.example.com"]);
  });

  test("a stored record is read back field by field; a broken one reads as blank", () => {
    expect(storedPhotoDetails({ name: "Hussain", website: 5, earlier: { name: ["H", 3, ""], other: ["x"] } }, null)).toEqual({ ...NO_PHOTO_DETAILS, name: "Hussain", earlier: { name: ["H"] } });
    expect(storedPhotoDetails(null, null)).toEqual(NO_PHOTO_DETAILS);
  });
});

test("before the first save the form starts from what the site already says, all but his phone number", () => {
  const profile = { ...DEFAULT_SEARCH_PROFILE, links: ["https://x.com/by_hussain_art", "https://www.instagram.com/by.Hussain.Art/"], email: "hello@hussain.art", phone: "+971 50 000 0000" };
  expect(startingPhotoDetails(profile, { website: "https://hussain.art", usageTerms: "All rights reserved." })).toEqual({
    name: "Hussain Marzooq",
    jobTitle: "",
    copyright: "Hussain Marzooq",
    usageTerms: "All rights reserved.",
    website: "https://hussain.art",
    instagram: "by.Hussain.Art",
    email: "hello@hussain.art",
    phone: "",
    city: "Dubai",
    country: "United Arab Emirates",
  });
});

describe("where a photo's rights are explained", () => {
  const details = { ...NO_PHOTO_DETAILS, website: "https://hussain.art", updatedAt: "2027-01-01T00:00:00.000Z" };

  test("the link in the usage terms, whatever stands after it; without one, his website", () => {
    for (const usageTerms of ["See https://hussain.art/licence", "See https://hussain.art/licence.", "(https://hussain.art/licence) for more", "https://hussain.art/licence, or ask"]) {
      expect(wantedRightsLink({ ...details, usageTerms }, "www.hussain-marzooq.com"), usageTerms).toEqual({ link: "https://hussain.art/licence", from: "usageTerms" });
    }
    expect(wantedRightsLink({ ...details, usageTerms: "Ask first." }, "")).toEqual({ link: "https://hussain.art", from: "website" });
  });

  test("with neither set it stays as the photo says it, unless that is a link he took away", () => {
    const without = { ...details, website: "", earlier: { usageTerms: ["See https://hussain.art/licence"], website: ["https://hussain.art"] } };
    expect(wantedRightsLink(without, "https://vogue.me/rights").link).toBe("https://vogue.me/rights");
    expect(["https://hussain.art/licence", "https://hussain.art"].map((says) => wantedRightsLink(without, says).link)).toEqual(["", ""]);
  });
});

test("the addresses a photo gives: the website, then the Instagram page", () => {
  expect(photoAddresses({ website: "https://hussain.art", instagram: "by.Hussain.Art" })).toEqual(["https://hussain.art", "https://www.instagram.com/by.Hussain.Art/"]);
  expect(photoAddresses({ website: "", instagram: "" })).toEqual([]);
});

describe("whose photo it is", () => {
  test.each([
    "Hussain Marzooq",
    "@Hussain.marzooq.visuals",
    "Hussain Marzooq\rinsta: @hussain.marzooq.visuals\rwww.hussain-marzooq.com\r",
    "© 2024 HUSSAIN MARZOOQ. All rights reserved.",
    "HM Visuals",
    "www.hussain.art",
    "",
    "Copyright 2024. All rights reserved.",
  ])("his: %j", (text) => expect(namesHim(text, details())).toBe(true));

  test.each(["Ali Hassan", "© 2024 Vogue Arabia", "Hussain Ali", "Picasa"])("someone else's: %j", (text) => expect(namesHim(text, details())).toBe(false));

  test("his under a name, a website or an email he used before", () => {
    expect(namesHim("Studio Nour", details({ earlier: { name: ["Studio Nour"] } }))).toBe(true);
    expect(namesHim("see www.nour.example.com", details({ earlier: { website: ["https://nour.example.com"] } }))).toBe(true);
    expect(namesHim("Studio Nour", details())).toBe(false);
  });
});
