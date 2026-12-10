// @vitest-environment jsdom
import { createElement, Fragment } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => createElement("img", { src, alt }),
}));
vi.mock("@/components/shared/upload/CloudinaryUploadButton", () => ({ CloudinaryUploadButton: () => null }));
vi.mock("@/lib/client/cleanup-uploaded-asset", () => ({ cleanupUploadedAsset: vi.fn() }));
vi.mock("@/components/admin/private-galleries/usePrivateGalleryMediaPicker", () => ({
  usePrivateGalleryMediaPicker: () => ({
    items: [],
    loading: false,
    loadingMore: false,
    error: null,
    nextCursor: null,
    searchValue: "",
    setSearchValue: () => undefined,
    clearSearch: () => undefined,
    loadMore: () => undefined,
  }),
}));

import { MediaPickerModal } from "@/components/admin/media-picker/MediaPickerModal";
import { TestimonialInspectModal } from "@/app/admin/(protected)/testimonials/components/TestimonialInspectModal";
import type { TestimonialItem } from "@/app/admin/(protected)/testimonials/components/TestimonialShared";
import { ConfirmDialog, deleteQuestion, useConfirmDialog } from "@/components/admin/choice-dialog/ConfirmDialog";

const REVIEW: TestimonialItem = {
  id: "r1",
  name: "Sara",
  email: null,
  about: null,
  location: "Dubai",
  review: "Lovely shoot.",
  rating: 5,
  profilePhotoUrl: null,
  photoUrls: [],
  isApproved: false,
  suspectedSpam: false,
  sortOrder: 0,
  createdAt: null,
  updatedAt: null,
};

const escape = () => fireEvent.keyDown(window, { key: "Escape" });
const scrollLocked = () => document.documentElement.style.overflow === "hidden";

function focusedOpener() {
  const button = document.createElement("button");
  document.body.appendChild(button);
  button.focus();
  return button;
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("media picker window", () => {
  test("is a named dialog on <body> that takes focus and gives it back", () => {
    const opener = focusedOpener();
    const { container, unmount } = render(createElement(MediaPickerModal, { onPick: vi.fn(), onClose: vi.fn() }));

    const dialog = screen.getByRole("dialog", { name: "Choose an image" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(container.contains(dialog)).toBe(false);
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(scrollLocked()).toBe(true);

    unmount();
    expect(document.activeElement).toBe(opener);
    expect(scrollLocked()).toBe(false);
  });

  test("Escape and a tap outside close it; a tap inside does not", () => {
    const onClose = vi.fn();
    render(createElement(MediaPickerModal, { onPick: vi.fn(), onClose }));

    fireEvent.click(screen.getByText("Pick from media library"));
    expect(onClose).not.toHaveBeenCalled();

    escape();
    fireEvent.click(screen.getByRole("dialog", { name: "Choose an image" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("testimonial window", () => {
  const inspect = (onClose: () => void) =>
    createElement(TestimonialInspectModal, {
      item: REVIEW,
      updating: false,
      deleting: false,
      onSetApproval: vi.fn(),
      onNotSpam: vi.fn(),
      onDelete: vi.fn(),
      onClose,
    });

  test("opens on Close, not Approve, and gives focus back", () => {
    const opener = focusedOpener();
    const { unmount } = render(inspect(vi.fn()));

    const dialog = screen.getByRole("dialog", { name: "Review by Sara" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(scrollLocked()).toBe(true);

    unmount();
    expect(document.activeElement).toBe(opener);
    expect(scrollLocked()).toBe(false);
  });

  test("Escape and a tap outside close it; a tap inside does not", () => {
    const onClose = vi.fn();
    render(inspect(onClose));

    fireEvent.click(screen.getByText("Lovely shoot.", { exact: false }));
    expect(onClose).not.toHaveBeenCalled();

    escape();
    fireEvent.click(screen.getByRole("dialog", { name: "Review by Sara" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  // As the testimonials screen wires it: the question renders beside the window, which skips Escape meanwhile.
  function ReviewWithQuestion({ onClose }: { onClose: () => void }) {
    const confirmation = useConfirmDialog();
    return createElement(
      Fragment,
      null,
      createElement(TestimonialInspectModal, {
        item: REVIEW,
        updating: false,
        deleting: false,
        onSetApproval: vi.fn(),
        onNotSpam: vi.fn(),
        onDelete: () => void confirmation.ask(deleteQuestion("the review from “Sara”")),
        onClose,
        closeOnEscape: !confirmation.asking,
      }),
      createElement(ConfirmDialog, { dialog: confirmation.dialog })
    );
  }

  test("a Delete question over it: Escape and a tap outside answer only the question", async () => {
    const onClose = vi.fn();
    render(createElement(ReviewWithQuestion, { onClose }));
    const question = { name: "Delete the review from “Sara”?" };

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await screen.findByRole("dialog", question);
    await act(async () => escape());
    expect(screen.queryByRole("dialog", question)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const asked = await screen.findByRole("dialog", question);
    await act(async () => {
      fireEvent.click(asked);
    });
    expect(screen.queryByRole("dialog", question)).toBeNull();

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Review by Sara" })).toBeTruthy();
  });
});
