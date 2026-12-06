import type { WorkPageDiscipline } from "@/lib/service-work-page";

export type Tag = {
  id: string;
  label: string;
  slug: string;
  description: string;
  isActive: boolean;
  order: number;
  mediaCount: number;
  /** The disciplines where public work carries the tag, so its tag page shows something. */
  pages: WorkPageDiscipline[];
};

export type TagPatch = Partial<
  Pick<Tag, "label" | "slug" | "description" | "isActive" | "order">
>;

export type NewTag = {
  label: string;
  slug: string;
  description: string;
};
