// @vitest-environment jsdom
import { StrictMode, createElement, type ReactElement } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { MintProgressWindow } from "@/app/admin/(protected)/media/components/nft/MintProgressWindow";
import { NftFileField } from "@/app/admin/(protected)/media/components/nft/NftFileField";

// NFT3e rehearsal: reopening the Media step showed a broken picture. The file's temporary address had been let go
// while the picture was still on screen — React's development build starts every component twice.

const held = new Set<string>();
let made = 0;

beforeEach(() => {
  held.clear();
  made = 0;
  URL.createObjectURL = () => {
    const address = `blob:file-${++made}`;
    held.add(address);
    return address;
  };
  URL.revokeObjectURL = (address) => void held.delete(address);
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

const picture = (name: string) => new File(["x"], name, { type: "image/jpeg" });
const strictly = (element: ReactElement) => createElement(StrictMode, null, element);
const field = (file: File) => strictly(createElement(NftFileField, { file, page: null, onPick: () => undefined }));
const shown = (selector: string) => document.querySelector<HTMLImageElement | HTMLVideoElement>(selector)!.src;

describe("the original's preview", () => {
  test("the Media step opened again with its file still shows it", () => {
    render(field(picture("dune.jpg")));
    expect(held).toContain(shown("img"));
  });

  test("so does a film, and the mint window", () => {
    render(field(new File(["x"], "dune.mp4", { type: "video/mp4" })));
    expect(held).toContain(shown("video"));
    cleanup();

    render(strictly(createElement(MintProgressWindow, { progress: { title: "Dune", file: picture("dune.jpg"), listed: true, step: "files", detail: null, seed: 0.5 } })));
    expect(held).toContain(shown("img"));
  });

  test("another file takes its place, and nothing is held once the step is left", () => {
    const view = render(field(picture("dune.jpg")));
    const first = shown("img");
    view.rerender(field(picture("palm.jpg")));
    expect(shown("img")).not.toBe(first);
    expect([...held]).toEqual([shown("img")]);
    view.unmount();
    expect(held.size).toBe(0);
  });
});
