import type { Appearance } from "@/app/api/_lib/media";
import type { MediaPerson } from "@/lib/linked-people";

export type { Appearance, MediaPerson };

export type TagLink = { label: string; href: string };

/** The disciplines with tag pages. */
export type TagPageDiscipline = "photography" | "videography";

/** The tag pages that exist, per discipline: a photo's tags open Photography's, a film's Videography's. `names`: every
 * active tag's name, where works without a tag page of their own are shown too. */
export type TagLinks = Partial<Record<TagPageDiscipline, Record<string, TagLink>>> & { names?: Record<string, string> };

/** A tag as a popup shows it: its name, opening its page when it has one. */
export type TagChipItem = { label: string; href: string | null };

export type MediaItem = {
  id: string;
  type: string;
  title: string;
  description: string | null;
  location: string | null;
  event: string | null;
  year: number | null;
  tags: string[];
  categories: string[];
  people: MediaPerson[];
  appearances: Appearance[];
  secureUrl: string | null;
  embedUrl: string | null;
  posterUrl: string | null;
  createdAt: string | null;
  /** The work's own address (DL1), or null: hidden, or its page is switched off. */
  href: string | null;
};
