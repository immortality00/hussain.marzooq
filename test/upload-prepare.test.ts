// @vitest-environment jsdom
import path from "node:path";
import { createElement, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { readSource, relativePath, sourceFiles } from "@/test/support/source-files";

const { sent, answers } = vi.hoisted(() => ({ sent: [] as File[], answers: { fail: null as string | null } }));
vi.mock("@/lib/client/cloudinary-direct-upload", () => ({
  uploadFileToCloudinary: async (file: File) => {
    if (answers.fail) throw new Error(answers.fail);
    sent.push(file);
    return { secureUrl: "https://res.cloudinary.com/demo/x.jpg", publicId: "x", resourceType: "image" };
  },
}));

vi.mock("@/hooks/usePhotoForSite", () => ({ usePhotoForSite: () => async (file: File) => ({ file, done: "Updated in the photo: website.", left: null }) }));
vi.mock("@/lib/client/cleanup-uploaded-asset", () => ({ cleanupUploadedAsset: () => undefined }));
vi.mock("next/image", () => ({ default: () => null }));

import { ImageField } from "@/components/admin/media-picker/ImageField";
import { CloudinaryMultiUploadButton } from "@/components/shared/upload/CloudinaryMultiUploadButton";
import { CloudinaryUploadButton } from "@/components/shared/upload/CloudinaryUploadButton";

const file = (name: string) => new File(["x"], name, { type: "image/jpeg" });
const ready = file("ready.jpg");
const pick = async (...files: File[]) => act(async () => void fireEvent.change(document.querySelector("input[type=file]")!, { target: { files } }));
const said = () => screen.queryByRole("status")?.textContent ?? null;

beforeEach(() => {
  sent.length = 0;
  answers.fail = null;
});
afterEach(cleanup);

describe("an upload button that prepares its files", () => {
  test("sends the prepared file and says what was done, until the file is cleared", async () => {
    const button = (filled: boolean) => createElement(CloudinaryUploadButton, { folder: "f", filled, prepare: async () => ({ file: ready, done: "Updated in the photo: website.", left: null }), onUploaded: () => undefined });
    const { rerender } = render(button(false));
    await pick(file("a.jpg"));
    expect(sent).toEqual([ready]);
    expect(said()).toBeNull();
    rerender(button(true));
    expect(said()).toBe("Updated in the photo: website.");
  });

  test("in a page's image, even one that keeps only its address: said until another image takes its place", async () => {
    function ShareImage() {
      const [url, setUrl] = useState("https://res.cloudinary.com/demo/before.jpg");
      return createElement("div", null, createElement(ImageField, { value: { url, publicId: "" }, onChange: (image) => setUrl(image.url) }), createElement("button", { onClick: () => setUrl("https://res.cloudinary.com/demo/other.jpg") }, "Another"));
    }
    render(createElement(ShareImage));
    expect(said()).toBeNull();
    await pick(file("a.jpg"));
    expect(said()).toBe("Updated in the photo: website.");
    fireEvent.click(screen.getByText("Another"));
    expect(said()).toBeNull();
  });

  test("says why one was left as it is, by name", async () => {
    render(createElement(CloudinaryUploadButton, { folder: "f", prepare: async (each: File) => ({ file: each, done: null, left: "it names “Ali Hassan”" }), onUploaded: () => undefined }));
    await pick(file("guest.jpg"));
    expect(said()).toBe("“guest.jpg” left as it is: it names “Ali Hassan”.");
  });

  test("says nothing of a file that did not go up, or that needed nothing", async () => {
    answers.fail = "Too large.";
    const errors: string[] = [];
    const answer = { file: ready, done: "Updated in the photo: website." as string | null, left: null };
    render(createElement(CloudinaryUploadButton, { folder: "f", prepare: async () => answer, onUploaded: () => undefined, onError: (text) => errors.push(text) }));
    await pick(file("a.jpg"));
    expect([said(), errors]).toEqual([null, ["Too large."]]);
    answers.fail = null;
    answer.done = null;
    await pick(file("a.jpg"));
    expect(said()).toBeNull();
  });

  test("several at once: only the ones left as they are are named", async () => {
    const why: Record<string, string> = { "guest.jpg": "it names “Ali Hassan”", "a.png": "only JPEG photos are updated", "b.png": "only JPEG photos are updated" };
    const prepare = async (each: File) => ({ file: each, done: "Updated in the photo: website.", left: why[each.name] ?? null });
    render(createElement(CloudinaryMultiUploadButton, { folder: "f", prepare, onUploaded: () => undefined }));
    await pick(file("a.jpg"), file("a.png"), file("guest.jpg"), file("b.png"));
    expect(sent).toHaveLength(4);
    expect([...screen.getByRole("status").children].map((line) => line.textContent)).toEqual(["“a.png”, “b.png” left as they are: only JPEG photos are updated.", "“guest.jpg” left as it is: it names “Ali Hassan”."]);
    await pick(file("c.jpg"));
    expect(said()).toBeNull();
  });

  test("without anything to prepare, the file goes up as it was picked", async () => {
    const picked = file("a.jpg");
    render(createElement(CloudinaryMultiUploadButton, { folder: "f", onUploaded: () => undefined }));
    await pick(picked);
    expect(sent).toEqual([picked]);
  });
});

describe("whose photos are touched", () => {
  const under = (...dirs: string[]) => dirs.flatMap((dir) => sourceFiles(path.join(process.cwd(), dir), /\.tsx?$/));

  test("every upload button in the admin brings his photos up to date", () => {
    const missing = under("app/admin", "components/admin").filter((name) => {
      const buttons = readSource(name).match(/<Cloudinary(?:Multi)?UploadButton[\s\S]*?\/>/g) ?? [];
      return buttons.some((button) => !/\bprepare=\{/.test(button));
    });
    expect(missing.map(relativePath)).toEqual([]);
  });

  test("a visitor's photo never is, and his details never reach the public site", () => {
    const details = /photo-upload"|usePhotoForSite|photoDetails\b|lib\/photo-details|lib\/server\/photo-details/;
    const shared = ["components/shared/upload/CloudinaryUploadButton.tsx", "components/shared/upload/CloudinaryMultiUploadButton.tsx"];
    const found = under("app/(site)", "components")
      .filter((name) => !relativePath(name).startsWith("components/admin") && details.test(readSource(name).replace(/^import type .*$/gm, "")))
      .map(relativePath);
    expect(found.filter((name) => !shared.includes(name))).toEqual([]);
    expect(readSource("lib/client/cloudinary-direct-upload.ts")).not.toMatch(details);
  });
});
