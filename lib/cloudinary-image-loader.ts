/**
 * Custom next/image loader — sends resizing to Cloudinary instead of Next's optimizer.
 *
 * Why: `/_next/image` downloads the FULL original from Cloudinary (multi-MB), re-encodes
 * it with sharp, then serves it. On a slow connection that blows past Next's 7s fetch
 * timeout and the request 500s — which is exactly what was happening (500s at 7.4s/7.9s/8.3s,
 * `UND_ERR_SOCKET` after ~2.6MB read).
 *
 * Cloudinary is already a CDN with a transformation pipeline, so the browser can fetch a
 * correctly-sized, auto-format image directly. No origin round-trip, no re-encode, no timeout.
 *
 * Every size of his own pictures keeps the author and the copyright line written in the file.
 *
 * Non-Cloudinary sources pass through untouched, except the private-gallery asset proxy
 * (/api/media/asset/...), which is same-origin and takes its width from a `w` query param.
 */

import { imageTransform, isHisPicture } from "@/lib/cloudinary-delivery";
import { isMediaAssetPath } from "@/lib/media-asset-path";

type LoaderArgs = {
  src: string;
  width: number;
  quality?: number;
};

const CLOUDINARY_HOST = "res.cloudinary.com";
const UPLOAD_SEGMENT = "/upload/";

/** Already carries an explicit transform (w_/h_/q_/f_) — don't stack another one. */
function hasTransform(src: string): boolean {
  return /\/upload\/[^/]*(?:^|,)?[whqf]_/.test(src);
}

/** The host itself, not a mention of it — a path or query naming it is not Cloudinary. */
function isCloudinaryUrl(src: string): boolean {
  try {
    return new URL(src).hostname === CLOUDINARY_HOST;
  } catch {
    return false;
  }
}

export default function cloudinaryImageLoader({ src, width }: LoaderArgs): string {
  if (isMediaAssetPath(src)) {
    return `${src}${src.includes("?") ? "&" : "?"}w=${width}`;
  }

  if (!isCloudinaryUrl(src) || !src.includes(UPLOAD_SEGMENT)) return src;
  if (hasTransform(src)) return src;

  return src.replace(UPLOAD_SEGMENT, `${UPLOAD_SEGMENT}${imageTransform(width, isHisPicture(src))}/`);
}
