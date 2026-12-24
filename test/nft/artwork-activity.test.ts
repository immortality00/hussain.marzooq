// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { PublicNftItem } from "@/lib/server/public-nfts";

// What the NFT window knows of an artwork: everything the site already has at once (NFT3i Gate 2: "the chain details are
// not instant"), then the chain — read when it opens, and again when the page gets a newer copy of the artwork (the one a
// refused listing comes back with, NFT2d Gate 2), so a listing that sold leaves the window too, not only its card.

const net = vi.hoisted(() => ({ reads: [] as string[], replies: [] as (object | Error)[], kept: null as unknown[] | null }));

vi.mock("@/lib/client/nft-public-api", () => ({
  readActivity: async (id: string) => {
    net.reads.push(id);
    const reply = net.replies.shift() ?? { history: [], resale: [], offers: [], offersRoyalty: null };
    if (reply instanceof Error) throw reply;
    return reply;
  },
  readPatiently: <T,>(read: () => Promise<T>) => read(),
}));
vi.mock("@/lib/client/nft-histories", () => ({ useKeptHistory: () => net.kept }));

import { useArtworkActivity } from "@/components/nft/collect/useArtworkActivity";

const row = (hash: string) => ({ event: "registered", hash });
const offer = (id: number) => ({ id, maker: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", amountMutez: 3_000_000, expiry: "2099-01-01T00:00:00Z" });
const artwork = (id: string, readAt: string, facts: object = {}) =>
  ({ id, token: { tokenId: 4, readAt, resale: null, facts } }) as unknown as PublicNftItem;

beforeEach(() => {
  Object.assign(net, { reads: [], replies: [], kept: null });
});

test("read when the window opens, again for a newer copy of the artwork, not for the same one", async () => {
  const hook = renderHook(({ item }) => useArtworkActivity(item), { initialProps: { item: artwork("a1", "2026-12-17T05:49:00.000Z") } });
  await waitFor(() => expect(hook.result.current?.live).toBe(true));
  expect(net.reads).toHaveLength(1);

  hook.rerender({ item: artwork("a1", "2026-12-17T05:49:00.000Z") });
  hook.rerender({ item: artwork("a1", "2026-12-17T05:52:54.000Z") });
  await waitFor(() => expect(net.reads).toHaveLength(2));
  hook.rerender({ item: artwork("a1", "2026-12-17T05:52:54.000Z") });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(net.reads).toHaveLength(2);
});

test("the offers and history the site keeps show before the chain answers, and stay when it doesn't", async () => {
  net.kept = [row("ooKept")];
  net.replies = [new Error("The chain can't be read right now.")];
  const hook = renderHook(() => useArtworkActivity(artwork("b1", "2026-12-24T10:00:00.000Z", { offers: [offer(2)], offersRoyalty: 1000 })));
  expect(hook.result.current).toMatchObject({ history: { state: "read", rows: [row("ooKept")] }, offers: [offer(2)], offersRoyalty: 1000, live: false });
  await waitFor(() => expect(net.reads).toHaveLength(1));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(hook.result.current?.history).toEqual({ state: "read", rows: [row("ooKept")] });
});

test("with nothing kept, a failed read says why", async () => {
  net.replies = [new Error("The chain can't be read right now.")];
  const hook = renderHook(() => useArtworkActivity(artwork("c1", "2026-12-24T10:00:00.000Z")));
  expect(hook.result.current?.history.state).toBe("reading");
  await waitFor(() => expect(hook.result.current?.history).toEqual({ state: "failed", error: "The chain can't be read right now." }));
});

test("a window opened again shows its last read at once; a newer copy of the artwork wins over it", async () => {
  net.replies = [{ history: [row("ooRead")], resale: [], offers: [offer(7)], offersRoyalty: null }];
  const first = renderHook(() => useArtworkActivity(artwork("d1", "2026-12-24T10:00:00.000Z")));
  await waitFor(() => expect(first.result.current?.live).toBe(true));
  first.unmount();

  const again = renderHook(() => useArtworkActivity(artwork("d1", "2026-12-24T10:00:00.000Z")));
  expect(again.result.current).toMatchObject({ history: { state: "read", rows: [row("ooRead")] }, offers: [offer(7)] });
  again.unmount();

  const newer = renderHook(() => useArtworkActivity(artwork("d1", "2026-12-24T10:05:00.000Z", { offers: [offer(7), offer(8)] })));
  expect(newer.result.current?.offers.map((entry) => entry.id)).toEqual([7, 8]);
});

test("an NFT not minted here reads nothing", () => {
  const hook = renderHook(() => useArtworkActivity({ id: "x", token: null } as unknown as PublicNftItem));
  expect(hook.result.current).toBeNull();
  expect(net.reads).toEqual([]);
});
