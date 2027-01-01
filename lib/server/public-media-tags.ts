import { getDb } from "@/lib/server/db";
import { buildPublicMediaQuery } from "@/lib/server/media-serializers";
import type { TagDiscipline } from "@/lib/server/media-tags";
import { buildFallback } from "@/lib/server/public-read";

export type PublicMediaTag = {
  slug: string;
  label: string;
  description: string;
};

export type DisciplineTag = {
  slug: string;
  label: string;
  count: number;
};

export type MediaMode = "image" | "video";

function serialize(doc: Record<string, unknown>): PublicMediaTag {
  return {
    slug: typeof doc.slug === "string" ? doc.slug : "",
    label: typeof doc.label === "string" ? doc.label : "",
    description: typeof doc.description === "string" ? doc.description : "",
  };
}

export function disciplineMatch(category: string, mediaMode: MediaMode) {
  return {
    $and: [
      buildPublicMediaQuery({ type: mediaMode === "image" ? "image" : "all", category }),
      ...(mediaMode === "video" ? [{ type: { $in: ["video", "embed"] } }] : []),
    ],
  };
}

export async function getPublicMediaTag(slug: string): Promise<PublicMediaTag | null> {
  try {
    const db = await getDb();
    const doc = await db.collection("media_tags").findOne({ slug, isActive: true });
    return doc ? serialize(doc as Record<string, unknown>) : null;
  } catch (error) {
    return buildFallback(error, null);
  }
}

/** Every active tag's name as Hussain wrote it, by its web-address form: what the site shows of a work's tags, and what a minted one's token says. */
export async function getTagNames(): Promise<Record<string, string>> {
  try {
    const db = await getDb();
    const docs = await db.collection("media_tags").find({ isActive: true }).project({ slug: 1, label: 1 }).toArray();
    return Object.fromEntries(docs.map((doc) => serialize(doc)).filter((tag) => tag.slug && tag.label).map((tag) => [tag.slug, tag.label]));
  } catch (error) {
    return buildFallback(error, {});
  }
}

// A tag earns a subpage/chip purely from the media: any active tag that at
// least one public item in this discipline carries. The `disciplines` field on
// media_tags is admin metadata only and does not gate the public page.
async function getDisciplineTagsImpl({
  category,
  mediaMode,
}: {
  category: TagDiscipline;
  mediaMode: MediaMode;
}): Promise<DisciplineTag[]> {
  const db = await getDb();

  const countRows = await db
    .collection("media")
    .aggregate<{ _id: string; count: number }>([
      { $match: disciplineMatch(category, mediaMode) },
      { $unwind: "$tags" },
      { $group: { _id: "$tags", count: { $sum: 1 } } },
    ])
    .toArray();

  const counts = new Map<string, number>();
  for (const row of countRows) {
    if (typeof row._id === "string" && row.count > 0) counts.set(row._id, row.count);
  }
  if (counts.size === 0) return [];

  const tags = await db
    .collection("media_tags")
    .find({ isActive: true, slug: { $in: [...counts.keys()] } })
    .toArray();

  // Most-used first, so the tags with the most work lead the nav row.
  return tags
    .map((doc) => {
      const slug = typeof doc.slug === "string" ? doc.slug : "";
      return {
        slug,
        label: typeof doc.label === "string" ? doc.label : slug,
        count: counts.get(slug) ?? 0,
      };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export async function getDisciplineTags(args: {
  category: TagDiscipline;
  mediaMode: MediaMode;
}): Promise<DisciplineTag[]> {
  try {
    return await getDisciplineTagsImpl(args);
  } catch (error) {
    return buildFallback(error, []);
  }
}
