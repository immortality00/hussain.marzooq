import { v2 as cloudinary } from "cloudinary";
import { describe, expect, test, vi } from "vitest";

vi.mock("@/lib/server/cloudinary", () => ({
  ensureCloudinaryConfigured: () => ({ cloudName: "demo", apiKey: "k", apiSecret: "s" }),
}));

const {
  cloudinaryFormatFromUrl,
  fullyQualifiedPublicId,
  normalizeAssetResourceType,
  normalizeDeliveryType,
  signedDeliveryUrl,
  withFreshVersion,
} = await import("@/lib/server/cloudinary-private");

describe("normalizeDeliveryType", () => {
  test("only 'authenticated' is authenticated", () => {
    expect(normalizeDeliveryType("authenticated")).toBe("authenticated");
    expect(normalizeDeliveryType("upload")).toBe("upload");
    expect(normalizeDeliveryType(undefined)).toBe("upload");
    expect(normalizeDeliveryType("private")).toBe("upload");
  });
});

describe("normalizeAssetResourceType", () => {
  test("only 'video' is video", () => {
    expect(normalizeAssetResourceType("video")).toBe("video");
    expect(normalizeAssetResourceType("image")).toBe("image");
    expect(normalizeAssetResourceType(null)).toBe("image");
  });
});

describe("cloudinaryFormatFromUrl", () => {
  test("reads the extension off a delivery URL", () => {
    expect(
      cloudinaryFormatFromUrl(
        "https://res.cloudinary.com/demo/image/upload/v1/hm_visuals/media/photography/shot.JPG"
      )
    ).toBe("jpg");
    expect(
      cloudinaryFormatFromUrl(
        "https://res.cloudinary.com/demo/video/authenticated/s--x--/v1/hm_visuals/media/videography/clip.mp4"
      )
    ).toBe("mp4");
  });

  test("returns empty for extensionless or missing input", () => {
    expect(cloudinaryFormatFromUrl(null)).toBe("");
    expect(cloudinaryFormatFromUrl("")).toBe("");
    expect(cloudinaryFormatFromUrl("https://res.cloudinary.com/demo/image/upload/v1/folder/name")).toBe("");
  });

  test("ignores a query string", () => {
    expect(cloudinaryFormatFromUrl("https://res.cloudinary.com/d/image/upload/a/b.png?x=1")).toBe("png");
  });
});

describe("fullyQualifiedPublicId", () => {
  test("carries resource type and delivery type", () => {
    expect(
      fullyQualifiedPublicId({
        publicId: "hm_visuals/media/photography/a",
        resourceType: "video",
        deliveryType: "authenticated",
      })
    ).toBe("video/authenticated/hm_visuals/media/photography/a");
  });
});

const { cloudinaryErrorMessage } = await import("@/lib/server/cloudinary-assets");

describe("cloudinaryErrorMessage", () => {
  test("reads Error, string and plain-object rejections", () => {
    expect(cloudinaryErrorMessage(new Error("boom"))).toBe("boom");
    expect(cloudinaryErrorMessage("boom")).toBe("boom");
    expect(cloudinaryErrorMessage({ message: "Cannot change type of a deleted resource" })).toBe(
      "Cannot change type of a deleted resource"
    );
    expect(cloudinaryErrorMessage({ error: { message: "Resource not found" } })).toBe(
      "Resource not found"
    );
  });

  test("never leaks [object Object]", () => {
    expect(cloudinaryErrorMessage({ http_code: 400 })).toBe("Unknown Cloudinary error.");
  });
});

describe("withFreshVersion", () => {
  const url = "https://res.cloudinary.com/demo/image/upload/v1792719028/hm_visuals/media/photography/a.png";

  test("moves the version to now, so no cached not-found can answer", () => {
    expect(withFreshVersion(url, 1_800_000_000_000)).toBe(
      "https://res.cloudinary.com/demo/image/upload/v1800000000/hm_visuals/media/photography/a.png"
    );
  });

  test("always changes it, even when the clock is behind the stored version", () => {
    expect(withFreshVersion(url, 0)).toContain("/v1792719029/");
  });

  test("leaves the public id alone and an address with no version unchanged", () => {
    expect(withFreshVersion(url, 1_800_000_000_000)).toContain("/hm_visuals/media/photography/a.png");
    expect(withFreshVersion("https://res.cloudinary.com/demo/image/upload/a.png")).toBe(
      "https://res.cloudinary.com/demo/image/upload/a.png"
    );
  });
});

describe("signedDeliveryUrl", () => {
  test("a gallery's photo keeps its author and copyright line in every size; a film and an original are as they were", () => {
    cloudinary.config({ cloud_name: "demo", api_key: "k", api_secret: "s" });
    const address = (resourceType: "image" | "video", width: number | null) =>
      signedDeliveryUrl({ publicId: "hm_visuals/media/photography/a", resourceType, deliveryType: "authenticated", width });
    expect(address("image", 1200)).toMatch(/\/s--[^/]+--\/[^/]*fl_keep_attribution[^/]*w_1200/);
    expect(address("image", null)).not.toContain("fl_");
    expect(address("video", 1200)).not.toContain("fl_");
  });
});
