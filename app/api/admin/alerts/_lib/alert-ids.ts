import { ObjectId } from "mongodb";

/** 1 to `max` alert ids, each 24 hex characters, repeats dropped; null for anything else. */
export function alertIdsOf(value: unknown, max: number): ObjectId[] | null {
  if (!Array.isArray(value) || !value.length || value.length > max) return null;
  const ids = new Set<string>();
  for (const id of value) {
    if (typeof id !== "string" || id.length !== 24 || !ObjectId.isValid(id)) return null;
    ids.add(id.toLowerCase());
  }
  return [...ids].map((id) => new ObjectId(id));
}
