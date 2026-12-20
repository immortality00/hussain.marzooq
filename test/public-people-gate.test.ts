import { beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";

// Every discipline page is on: works get their addresses (DL1).
vi.mock("@/lib/server/page-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/page-settings")>()),
  getAllPageSettings: async () =>
    ["photography", "videography", "nft"].map((slug) => ({ slug, isActive: true, updatedAt: null })),
}));

const PERSON_ID = new ObjectId().toString();
const OTHER_GATED_ID = new ObjectId().toString();
const OTHER_PUBLIC_ID = new ObjectId().toString();

const cookies = vi.hoisted(() => vi.fn(async () => ({ get: () => ({ value: "cookie" }) })));
vi.mock("next/headers", () => ({ cookies }));

vi.mock("@/lib/password-gate", () => ({
  getPersonGateSecret: () => "secret",
  personGateCookieName: (id: string) => `hm_person_${id}`,
  verifyPersonGateCookieValue: () => true,
}));

function toComparable(value: unknown) {
  return value instanceof ObjectId ? value.toHexString() : value;
}

function matchesField(value: unknown, cond: unknown): boolean {
  if (cond === null) return value === null || value === undefined;
  if (cond !== null && typeof cond === "object" && !Array.isArray(cond) && !(cond instanceof Date)) {
    const ops = cond as Record<string, unknown>;
    if ("$lte" in ops) return value instanceof Date && value.getTime() <= (ops.$lte as Date).getTime();
    if ("$ne" in ops) return toComparable(value) !== toComparable(ops.$ne);
    if ("$exists" in ops) return (value !== undefined) === ops.$exists;
    if ("$in" in ops) {
      const list = (ops.$in as unknown[]).map(toComparable);
      if (Array.isArray(value)) return value.some((v) => list.includes(toComparable(v)));
      return list.includes(toComparable(value));
    }
  }
  if (Array.isArray(value)) return value.map(toComparable).includes(toComparable(cond));
  return toComparable(value) === toComparable(cond);
}

function matchesFilter(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([key, cond]) => {
    if (key === "$and") return (cond as Record<string, unknown>[]).every((f) => matchesFilter(doc, f));
    if (key === "$or") return (cond as Record<string, unknown>[]).some((f) => matchesFilter(doc, f));
    return matchesField(doc[key], cond);
  });
}

let personDoc: Record<string, unknown>;
let mediaDocs: Record<string, unknown>[];
let otherPeople: Record<string, unknown>[];
let galleries: Record<string, unknown>[];

function collection(name: string) {
  if (name === "people_profiles") {
    return {
      findOne: async (filter: Record<string, unknown>) =>
        matchesFilter(personDoc, filter) ? personDoc : null,
      find: (filter: Record<string, unknown>) => ({
        project: () => ({
          toArray: async () => otherPeople.filter((d) => matchesFilter(d, filter)),
        }),
      }),
    };
  }
  if (name === "media") {
    return {
      find: (filter: Record<string, unknown>) => ({
        sort: () => ({
          limit: () => ({
            toArray: async () => mediaDocs.filter((d) => matchesFilter(d, filter)),
          }),
        }),
      }),
    };
  }
  if (name === "private_galleries") {
    return {
      distinct: async (_field: string, filter: Record<string, unknown>) =>
        galleries.filter((g) => matchesFilter(g, filter)).flatMap((g) => g.mediaIds as string[]),
    };
  }
  throw new Error(`unexpected collection ${name}`);
}

vi.mock("@/lib/server/db", () => ({ getDb: async () => ({ collection }) }));

beforeEach(() => {
  personDoc = {
    _id: new ObjectId(PERSON_ID),
    name: "Subject",
    slug: "subject",
    isPrivate: true,
    accessToken: "tok",
    passwordHash: "hash",
  };
  mediaDocs = [];
  otherPeople = [];
  galleries = [];
});

describe("an unlocked private person page", () => {
  test("shows the person's own hidden media", async () => {
    mediaDocs = [{ _id: new ObjectId(), peopleIds: [PERSON_ID], isPublic: false }];

    const { getUnlockedPersonPage } = await import("@/lib/server/public-people");
    const result = await getUnlockedPersonPage("subject");

    expect(result.state).toBe("open");
    if (result.state === "open") expect(result.person.mediaItems).toHaveLength(1);
  });

  test("never reveals media scheduled for later", async () => {
    mediaDocs = [
      { _id: new ObjectId(), peopleIds: [PERSON_ID], isPublic: false },
      { _id: new ObjectId(), peopleIds: [PERSON_ID], isPublic: true, publishAt: new Date(Date.now() + 86_400_000) },
    ];

    const { getUnlockedPersonPage } = await import("@/lib/server/public-people");
    const result = await getUnlockedPersonPage("subject");

    expect(result.state).toBe("open");
    if (result.state === "open") expect(result.person.mediaItems).toHaveLength(1);
  });

  test("never reveals media that is in a Private Gallery", async () => {
    const inGallery = new ObjectId();
    mediaDocs = [{ _id: inGallery, peopleIds: [PERSON_ID], isPublic: false, deliveryType: "authenticated" }];
    galleries = [{ _id: new ObjectId(), mediaIds: [String(inGallery)] }];

    const { getUnlockedPersonPage } = await import("@/lib/server/public-people");
    const result = await getUnlockedPersonPage("subject");

    expect(result.state).toBe("open");
    if (result.state === "open") expect(result.person.mediaItems).toHaveLength(0);
  });

  test("reads the person's own private files through the site, with the person in the address", async () => {
    const locked = new ObjectId();
    mediaDocs = [
      {
        _id: locked,
        peopleIds: [PERSON_ID],
        isPublic: false,
        deliveryType: "authenticated",
        secureUrl: "https://res.cloudinary.com/demo/image/authenticated/s--sig--/v1/hm_visuals/media/a.jpg",
      },
    ];

    const { getUnlockedPersonPage } = await import("@/lib/server/public-people");
    const result = await getUnlockedPersonPage("subject");

    expect(result.state).toBe("open");
    if (result.state === "open") {
      expect(result.person.mediaItems[0]!.secureUrl).toBe(`/api/media/asset/${locked}?p=subject`);
      expect(result.person.featuredImage).toBe(`/api/media/asset/${locked}?p=subject`);
    }
  });

  test("never reveals media hidden because a different, still-gated person appears in it", async () => {
    mediaDocs = [
      { _id: new ObjectId(), peopleIds: [PERSON_ID, OTHER_GATED_ID], isPublic: false },
    ];
    otherPeople = [{ _id: new ObjectId(OTHER_GATED_ID), isPrivate: true }];

    const { getUnlockedPersonPage } = await import("@/lib/server/public-people");
    const result = await getUnlockedPersonPage("subject");

    expect(result.state).toBe("open");
    if (result.state === "open") expect(result.person.mediaItems).toHaveLength(0);
  });

  test("links the other public people on its media, but never the protected person", async () => {
    mediaDocs = [
      { _id: new ObjectId(), peopleIds: [PERSON_ID, OTHER_PUBLIC_ID], people: ["Subject", "Pat"], isPublic: false },
    ];
    otherPeople = [
      { _id: new ObjectId(PERSON_ID), slug: "subject", isPrivate: true },
      { _id: new ObjectId(OTHER_PUBLIC_ID), slug: "pat", isPrivate: false, isPublic: true },
    ];

    const { getUnlockedPersonPage } = await import("@/lib/server/public-people");
    const result = await getUnlockedPersonPage("subject");

    expect(result.state).toBe("open");
    if (result.state === "open") {
      expect(result.person.mediaItems[0]!.people).toEqual([
        { name: "Subject", slug: null },
        { name: "Pat", slug: "pat" },
      ]);
    }
  });

  test("still shows media co-appearing with an ordinary, non-gated person", async () => {
    mediaDocs = [
      { _id: new ObjectId(), peopleIds: [PERSON_ID, OTHER_PUBLIC_ID], isPublic: false },
    ];
    otherPeople = [{ _id: new ObjectId(OTHER_PUBLIC_ID), isPrivate: false, isPublic: true }];

    const { getUnlockedPersonPage } = await import("@/lib/server/public-people");
    const result = await getUnlockedPersonPage("subject");

    expect(result.state).toBe("open");
    if (result.state === "open") expect(result.person.mediaItems).toHaveLength(1);
  });
});

describe("the cached public page of a password-protected profile", () => {
  test("is its lock, even for a browser holding a valid unlock cookie, and never reads cookies", async () => {
    mediaDocs = [{ _id: new ObjectId(), peopleIds: [PERSON_ID], isPublic: false }];
    cookies.mockClear();

    const { getPersonPageBySlug } = await import("@/lib/server/public-people");
    const result = await getPersonPageBySlug("subject");

    expect(result).toEqual({ state: "locked", slug: "subject", name: "Subject", bio: null, avatarUrl: null });
    expect(cookies).not.toHaveBeenCalled();
  });

  test("with no password says content is not available", async () => {
    personDoc.passwordHash = "";

    const { getPersonPageBySlug } = await import("@/lib/server/public-people");
    expect((await getPersonPageBySlug("subject")).state).toBe("unavailable");
  });
});

describe("the unlocked page", () => {
  test("never opens a profile that isn't password-protected", async () => {
    personDoc.isPrivate = false;
    mediaDocs = [{ _id: new ObjectId(), peopleIds: [PERSON_ID], isPublic: false }];

    const { getUnlockedPersonPage, personUnlockedHere } = await import("@/lib/server/public-people");
    expect(await getUnlockedPersonPage("subject")).toEqual({ state: "missing" });
    expect(await personUnlockedHere("subject")).toBe(false);
  });

  test("never opens without the profile's current access token (a changed password)", async () => {
    personDoc.accessToken = "";

    const { getUnlockedPersonPage, personUnlockedHere } = await import("@/lib/server/public-people");
    expect(await getUnlockedPersonPage("subject")).toEqual({ state: "missing" });
    expect(await personUnlockedHere("subject")).toBe(false);
  });

  test("a hidden profile is missing", async () => {
    personDoc.isPublic = false;

    const { getUnlockedPersonPage } = await import("@/lib/server/public-people");
    expect(await getUnlockedPersonPage("subject")).toEqual({ state: "missing" });
  });

  test("the lock page's question says yes for an unlocked browser", async () => {
    const { personUnlockedHere } = await import("@/lib/server/public-people");
    expect(await personUnlockedHere("subject")).toBe(true);
  });
});
