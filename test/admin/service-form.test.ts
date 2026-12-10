// @vitest-environment jsdom
import { createElement } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import ServiceForm from "@/app/admin/(protected)/services/components/ServiceForm";
import type { Service, ServiceCategory } from "@/app/admin/(protected)/services/lib/types";

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => createElement("img", { src, alt }),
}));
vi.mock("@/components/shared/upload/CloudinaryUploadButton", () => ({ CloudinaryUploadButton: () => null }));
vi.mock("@/lib/client/cleanup-uploaded-asset", () => ({ cleanupUploadedAsset: vi.fn() }));
vi.mock("@/hooks/useAdminNavigate", () => ({ useAdminNavigate: () => ({ navigate: vi.fn(), navigationCover: null }) }));
// The gallery-page picker reads the tag list; these tests don't need any tags.
vi.mock("@/hooks/useAdminData", async () => ({
  ...(await vi.importActual<object>("@/hooks/useAdminData")),
  useAdminSlice: () => [[], () => undefined],
}));

const CATEGORIES: ServiceCategory[] = [
  { id: "c1", name: "Photography", slug: "photography", isActive: true, order: 0 },
  { id: "c2", name: "Others", slug: "others", isActive: true, order: 1 },
];

const SERVICE: Service = {
  id: "s1",
  name: "Editorial",
  slug: "editorial",
  category: "photography",
  categoryId: "c1",
  description: "",
  startingPrice: 1000,
  currency: "AED",
  imageUrl: "",
  workPage: "",
  isActive: true,
  isArchived: false,
  order: 0,
  inquiriesCount: 0,
  updatedAt: null,
};

function form(props: Partial<Parameters<typeof ServiceForm>[0]> = {}) {
  return createElement(ServiceForm, {
    initial: SERVICE,
    categories: CATEGORIES,
    busy: false,
    onSave: async () => undefined,
    onClose: () => undefined,
    ...props,
  });
}

const nameField = () => screen.getByRole("textbox", { name: "Name" }) as HTMLInputElement;
const backToList = () => screen.getByRole("button", { name: "Back to list" });
const discardQuestion = () => screen.queryByRole("dialog", { name: "Discard your changes?" });

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("service form", () => {
  test("sits in the page, not in a window, under the Services title", () => {
    render(form());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "Services" })).toBeTruthy();
    expect(screen.getByText("Edit service")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Update" })).toBeTruthy();
  });

  test("a new service says Create service and Create", () => {
    render(form({ initial: null }));
    expect(screen.getByText("Create service")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Create" })).toBeTruthy();
  });

  test("with nothing changed, Back to list and Cancel leave at once", async () => {
    const onClose = vi.fn();
    render(form({ onClose }));
    await act(async () => {
      fireEvent.click(backToList());
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    });
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(discardQuestion()).toBeNull();
  });

  test("with a change, leaving asks; Keep editing keeps it, Discard leaves", async () => {
    const onClose = vi.fn();
    render(form({ onClose }));
    fireEvent.change(nameField(), { target: { value: "Changed" } });

    fireEvent.click(backToList());
    const question = await screen.findByRole("dialog", { name: "Discard your changes?" });
    await act(async () => {
      fireEvent.click(within(question).getByRole("button", { name: "Keep editing" }));
    });
    expect(discardQuestion()).toBeNull();
    expect(nameField().value).toBe("Changed");
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await screen.findByRole("dialog", { name: "Discard your changes?" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("changing a field back to what it was counts as no change", async () => {
    const onClose = vi.fn();
    render(form({ onClose }));
    fireEvent.change(nameField(), { target: { value: "Changed" } });
    fireEvent.change(nameField(), { target: { value: "Editorial" } });

    await act(async () => {
      fireEvent.click(backToList());
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(discardQuestion()).toBeNull();
  });

  test("saves the trimmed fields, and nothing can be left while it saves", async () => {
    let finish: () => void = () => undefined;
    const onSave = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const onClose = vi.fn();
    render(form({ onSave, onClose }));
    fireEvent.change(nameField(), { target: { value: "  Portraits  " } });

    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Portraits", slug: "editorial", categoryId: "c1", startingPrice: 1000, currency: "AED" }),
    );
    expect((backToList() as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true);
    expect(nameField().disabled).toBe(true);

    await act(async () => finish());
    expect(nameField().disabled).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });
});
