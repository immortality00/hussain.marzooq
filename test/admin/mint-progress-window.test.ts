// @vitest-environment jsdom
import { createElement } from "react";
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, test } from "vitest";
import { MintProgressWindow } from "@/app/admin/(protected)/media/components/nft/MintProgressWindow";
import { mintTrack } from "@/app/admin/(protected)/media/lib/mint/mint-steps";
import type { MintProgress } from "@/app/admin/(protected)/media/lib/mint/useMintSave";

// NFT3c Gate 2: a mint's progress stays on screen in its own window, with its real figures, until it ends.

beforeEach(() => {
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = () => {};
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});

const progress = (over: Partial<MintProgress>): MintProgress => ({
  title: "Dune",
  file: new File(["x"], "dune.jpg", { type: "image/jpeg" }),
  listed: true,
  step: "files",
  detail: null,
  seed: 0.5,
  ...over,
});

describe("MintProgressWindow", () => {
  test("nothing while no mint runs", () => {
    render(createElement(MintProgressWindow, { progress: null }));
    expect(document.body.textContent).toBe("");
  });

  test("the original's upload, in percent", () => {
    const view = render(createElement(MintProgressWindow, { progress: progress({ step: "ipfs", detail: { kind: "upload", percent: 57 } }) }));
    expect(document.body.textContent).toContain("Minting “Dune”");
    expect(document.body.textContent).toContain("Uploading the original to IPFS…");
    expect(document.body.textContent).toContain("57% of the original uploaded");
    expect(document.body.textContent).toContain("02 / 09");
    view.unmount();
  });

  test("the chain: the block it landed in and the blocks toward final", () => {
    const view = render(createElement(MintProgressWindow, { progress: progress({ step: "chain", detail: { kind: "blocks", level: 6_166_006, head: 6_166_007 } }) }));
    expect(document.body.textContent).toContain("Waiting for the chain to confirm…");
    expect(document.body.textContent).toContain("In block 6,166,006 · 1 of 2");
    view.unmount();
  });

  test("the track shows the listing's two steps only when the artwork is listed at mint", () => {
    expect(mintTrack(false).map((step) => step.key)).toEqual(["files", "ipfs", "site", "metadata", "wallet", "chain", "saving"]);
    expect(mintTrack(true)).toHaveLength(9);
  });
});
