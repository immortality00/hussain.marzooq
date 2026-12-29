import { vi } from "vitest";

// Netlify Blobs in memory: vi.mock("@netlify/blobs", async () => (await import("@/test/support/memory-blobs")).memoryBlobs).

type Blobs = {
  files: Map<string, string>;
  /** Set to make every call fail. */
  down: Error | null;
  keepsFailing: Set<string>;
  /** What a quick ("eventual") read answers instead of the file: an old copy, or null for none. */
  copies: Map<string, string | null>;
};

// On globalThis, so a test that resets its modules still shares one store with the code it runs.
const shared = globalThis as { memoryBlobFiles?: Blobs };
export const blobs: Blobs = (shared.memoryBlobFiles ??= { files: new Map(), down: null, keepsFailing: new Set(), copies: new Map() });

export function resetMemoryBlobs() {
  blobs.files.clear();
  blobs.keepsFailing.clear();
  blobs.copies.clear();
  blobs.down = null;
}

function check(key?: string) {
  if (blobs.down) throw blobs.down;
  if (key && blobs.keepsFailing.has(key)) throw new Error(`${key} failed`);
}

export const memoryBlobs = {
  getStore: vi.fn((name: string) => ({
    get: async (key: string, options?: { type?: string; consistency?: string }) => {
      check(key);
      const path = `${name}/${key}`;
      const value = options?.consistency !== "strong" && blobs.copies.has(path) ? blobs.copies.get(path) : blobs.files.get(path);
      return value === undefined || value === null ? null : options?.type === "json" ? JSON.parse(value) : value;
    },
    set: async (key: string, value: string) => (check(key), void blobs.files.set(`${name}/${key}`, value)),
    setJSON: async (key: string, value: unknown) => (check(key), void blobs.files.set(`${name}/${key}`, JSON.stringify(value))),
    delete: async (key: string) => (check(key), void blobs.files.delete(`${name}/${key}`)),
    list: async ({ prefix = "" }: { prefix?: string } = {}) => {
      check();
      const start = `${name}/`;
      const keys = [...blobs.files.keys()].filter((key) => key.startsWith(start + prefix)).map((key) => key.slice(start.length));
      return { blobs: keys.map((key) => ({ key, etag: "" })), directories: [] };
    },
  })),
};
