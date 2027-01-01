import {
  CLOUDINARY_BLOG_FOLDER,
  CLOUDINARY_LINK_LOGOS_FOLDER,
  CLOUDINARY_MEDIA_FOLDER,
  CLOUDINARY_MEDIA_POSTERS_FOLDER,
  CLOUDINARY_SECTIONS_FOLDER,
  CLOUDINARY_SERVICES_FOLDER,
} from "@/lib/cloudinary-folders";
import { heightCapForWidth } from "@/lib/cloudinary-limits";
import {
  IMAGE_DEVICE_SIZES,
  IMAGE_SIZES,
  TEXTURE_WIDTH,
  TEXTURE_WIDTH_SMALL,
  TRANSITION_IMAGE_WIDTH,
} from "@/lib/image-sizes";

export const VIDEO_FRAME_TRANSFORM = "so_0";

/** A video's first frame as a picture (a blog cover, U7), sized like a 1200px photo. */
export const VIDEO_COVER_TRANSFORM = `${VIDEO_FRAME_TRANSFORM},${imageTransform(1200)}`;

export const STRICT_IMAGE_FORMATS = [
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "avif",
  "heic",
  "heif",
  "tiff",
  "bmp",
  "svg",
];

/** Cloudinary drops what a photo says about itself when it makes a size of it. This keeps its author and its copyright
 * line, and nothing else: not the camera, not the place. */
export const KEEP_CREDIT = "keep_attribution";

const HIS_FOLDERS = [CLOUDINARY_MEDIA_FOLDER, CLOUDINARY_SECTIONS_FOLDER, CLOUDINARY_SERVICES_FOLDER, CLOUDINARY_BLOG_FOLDER];
/** Inside those folders, but not his: a video site's thumbnail, another site's logo. */
const OTHERS_FOLDERS = [CLOUDINARY_MEDIA_POSTERS_FOLDER, CLOUDINARY_LINK_LOGOS_FOLDER];

/** Whether an address is one of Hussain's own pictures. A photo sent with a review isn't: what it says about the visitor
 * stays out of every size. */
export function isHisPicture(url: string): boolean {
  const within = (folder: string) => url.includes(`/${folder}/`);
  return url.includes("/image/upload/") && HIS_FOLDERS.some(within) && !OTHERS_FOLDERS.some(within);
}

/** A picture at most `width` wide; with `credit`, its author and copyright line stay in it. */
export function imageTransform(width: number, credit = false): string {
  return `w_${width},h_${heightCapForWidth(width)},c_limit,q_auto,f_auto${credit ? `,fl_${KEEP_CREDIT}` : ""}`;
}

/** The still of an uploaded video's address through `transform`; "" for anything else. */
export function videoFrameUrl(url: string, transform: string): string {
  const match = url.match(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/)(.+)\.[a-z0-9]+$/i);
  return match ? `${match[1]}${transform}/${match[2]}.jpg` : "";
}

export function textureTransform(width: number): string {
  return `w_${width},c_limit,q_auto,f_auto`;
}

export function deliveredTransforms(): string[] {
  const imageWidths = [...IMAGE_DEVICE_SIZES, ...IMAGE_SIZES, TRANSITION_IMAGE_WIDTH];
  return [
    ...imageWidths.map((width) => imageTransform(width)),
    ...imageWidths.map((width) => imageTransform(width, true)),
    ...[TEXTURE_WIDTH, TEXTURE_WIDTH_SMALL].map(textureTransform),
  ];
}

export function strictAllowList(): string[] {
  return [
    ...deliveredTransforms().flatMap((transform) => [
      transform,
      ...STRICT_IMAGE_FORMATS.map((format) => `${transform}/${format}`),
    ]),
    VIDEO_FRAME_TRANSFORM,
    `${VIDEO_FRAME_TRANSFORM}/jpg`,
    VIDEO_COVER_TRANSFORM,
    `${VIDEO_COVER_TRANSFORM}/jpg`,
  ];
}
