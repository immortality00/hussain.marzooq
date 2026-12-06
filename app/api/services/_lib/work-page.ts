import type { Db } from "mongodb";
import { parseWorkPage } from "@/lib/service-work-page";

export type WorkPageResult = { ok: true; value: string } | { ok: false; error: string };

/**
 * Where a service's gallery button goes: "" for the category's main page, or "<discipline>/<tag slug>" for a tag
 * that exists. Anything else is refused, naming what was sent.
 */
export async function readWorkPage(db: Db, raw: unknown): Promise<WorkPageResult> {
  if (raw === undefined || raw === null || raw === "") return { ok: true, value: "" };

  const shown = typeof raw === "string" ? raw.trim().slice(0, 100) : "";
  const chosen = parseWorkPage(typeof raw === "string" ? raw.trim() : raw);
  const refused: WorkPageResult = {
    ok: false,
    error: shown ? `“${shown}” isn't a tag page.` : "Choose the gallery page from the list.",
  };
  if (!chosen) return refused;

  const tag = await db.collection("media_tags").findOne({ slug: chosen.tag }, { projection: { _id: 1 } });
  return tag ? { ok: true, value: `${chosen.discipline}/${chosen.tag}` } : refused;
}
