import { describe, expect, test } from "vitest";
import { workDescription, workJsonLd, workMetadata, type WorkFacts } from "@/lib/seo/work-pages";

const PHOTO = "https://res.cloudinary.com/demo/image/upload/v1/hm_visuals/media/photography/dune.jpg";
const POSTER = "https://res.cloudinary.com/demo/image/upload/v1/hm_visuals/media/posters/abc.jpg";

const photo: WorkFacts = {
  discipline: "photography",
  path: "/photography/dune",
  title: "Dune",
  description: null,
  year: 2026,
  location: "Dubai",
  event: "Salsanama",
  image: PHOTO,
  film: null,
  createdAt: "2026-10-01T00:00:00.000Z",
};

describe("a work's own page, shared or searched", () => {
  test("is titled and described by the work, with its own picture at the share size", () => {
    const metadata = workMetadata(photo, "Photography by Hussain Marzooq.");

    expect(metadata.title).toBe("Dune — Hussain.Art");
    expect(metadata.description).toBe("2026 • Dubai • Salsanama");
    expect(metadata.alternates?.canonical).toBe("/photography/dune");
    expect(JSON.stringify(metadata.openGraph)).toContain("w_1200");
  });

  test("falls back from the work's description to its details, then to the page's", () => {
    expect(workDescription({ ...photo, description: "Golden light." }, "Page")).toBe("Golden light.");
    expect(workDescription({ ...photo, year: null, location: null, event: null }, "Page")).toBe("Page");
  });

  test("marks a picture as credited to its maker, at the image sitemap's size", () => {
    const [crumbs, picture] = workJsonLd(photo, "Hussain Marzooq");

    expect(crumbs).toMatchObject({ "@type": "BreadcrumbList" });
    expect(picture).toMatchObject({
      "@type": "ImageObject",
      name: "Dune",
      creditText: "Hussain Marzooq",
      copyrightNotice: "© Hussain Marzooq",
      creator: { "@type": "Person", name: "Hussain Marzooq" },
    });
    expect(String(picture?.contentUrl)).toContain("w_1920");
  });

  test("marks a film as a video: its page is its watch page", () => {
    const film: WorkFacts = {
      ...photo,
      discipline: "videography",
      path: "/videography/show",
      image: POSTER,
      film: { file: null, embed: "https://www.youtube-nocookie.com/embed/abcdefghijk" },
    };
    const [, video] = workJsonLd(film, "Hussain Marzooq");

    expect(video).toMatchObject({
      "@type": "VideoObject",
      thumbnailUrl: POSTER,
      embedUrl: "https://www.youtube-nocookie.com/embed/abcdefghijk",
      uploadDate: "2026-10-01T00:00:00.000Z",
    });
  });
});
