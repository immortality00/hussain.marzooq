// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { PublicNftItem } from "@/lib/server/public-nfts";

// The NFT window's history and collectors' listings: read when it opens, and again when the page gets a newer copy of
// the artwork — the one a refused listing comes back with (NFT2d Gate 2, 2026-12-17), so a listing that sold leaves
// the window's In secondary box too, not only its card.

const { reads } = vi.hoisted(() => ({ reads: [] as string[] }));

vi.mock("@/lib/client/nft-public-api", () => ({
  readActivity: async (id: string) => {
    reads.push(id);
    return { history: [], resale: [] };
  },
  readPatiently: <T,>(read: () => Promise<T>) => read(),
}));

import { useArtworkActivity } from "@/components/nft/collect/useArtworkActivity";

const artwork = (readAt: string) => ({ id: "64b0000000000000000c0113", token: { tokenId: 4, readAt } }) as unknown as PublicNftItem;

beforeEach(() => {
  reads.length = 0;
});

test("read when the window opens, again for a newer copy of the artwork, not for the same one", async () => {
  const hook = renderHook(({ item }) => useArtworkActivity(item), { initialProps: { item: artwork("2026-12-17T05:49:00.000Z") } });
  await waitFor(() => expect(hook.result.current.state).toBe("read"));
  expect(reads).toHaveLength(1);

  hook.rerender({ item: artwork("2026-12-17T05:49:00.000Z") });
  hook.rerender({ item: artwork("2026-12-17T05:52:54.000Z") });
  await waitFor(() => expect(reads).toHaveLength(2));
  hook.rerender({ item: artwork("2026-12-17T05:52:54.000Z") });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(reads).toHaveLength(2);
});

test("an NFT not minted here reads nothing", () => {
  const hook = renderHook(() => useArtworkActivity({ id: "x", token: null } as unknown as PublicNftItem));
  expect(hook.result.current).toEqual({ state: "none" });
  expect(reads).toEqual([]);
});
