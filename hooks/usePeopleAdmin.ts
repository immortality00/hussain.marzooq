"use client";

import { useMemo, useState, type MouseEvent } from "react";
import { useAdminSlice } from "@/hooks/useAdminData";
import { useSearchParams } from "next/navigation";
import { leaveList, returnToRow, rowElement } from "@/lib/client/list-return";
import { PEOPLE_LIST, PEOPLE_LIST_PARAMS } from "@/app/admin/(protected)/people/lib/people-list";
import { useAddressValues } from "./useAddressValues";
import { useDebouncedText } from "./useDebouncedSearch";
import { runBulkAction } from "@/components/admin/bulk/useBulkSelection";
import { bulkResultText } from "@/components/admin/bulk/bulk-result";
import { useRecordChangedDialog } from "@/components/admin/record-changed/RecordChangedDialog";
import { saveGuarded } from "@/lib/record-changed";
import { deletePerson, savePerson, savePersonWithUsageCheck } from "@/app/admin/(protected)/people/lib/api";
import { useMediaUsageDialog } from "@/components/admin/media-usage/useMediaUsageDialog";
import { deleteQuestion, useConfirmDialog } from "@/components/admin/choice-dialog/ConfirmDialog";
import { countOf } from "@/lib/plural";
import { errorMessage, useAdminAction } from "./useAdminAction";
import { cleanupUploadedAsset } from "@/lib/client/cleanup-uploaded-asset";
import { formChanged } from "@/lib/form-changed";
import { useLatest } from "./useLatest";
import { useUnsavedEdits } from "./useUnsavedEdits";

export type PersonVisibility = "public" | "private" | "hidden";

// The form's fields as it opened, so a pull to refresh can tell whether anything is unsaved.
type PersonFields = { name: string; slug: string; bio: string; avatarUrl: string; visibility: PersonVisibility; password: string };
const NO_PERSON: PersonFields = { name: "", slug: "", bio: "", avatarUrl: "", visibility: "public", password: "" };

export type PersonItem = {
  id: string;
  name: string;
  slug: string;
  bio: string | null;
  avatarUrl: string | null;
  isPublic: boolean;
  isPrivate: boolean;
  hasPassword: boolean;
  removalRequestedAt: string | null;
  removalApprovedAt: string | null;
  updatedAt: string | null;
};

function toVisibility(item: Pick<PersonItem, "isPublic" | "isPrivate">): PersonVisibility {
  if (item.isPublic === false) return "hidden";
  if (item.isPrivate) return "private";
  return "public";
}

export function usePeopleAdmin() {
  const searchParams = useSearchParams();
  const createPrefill = (searchParams.get("create") ?? "").trim();

  const [items, setItems] = useAdminSlice("people");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const { feedback: banner, setFeedback: setBanner } = useAdminAction();

  const [mode, setMode] = useState<"list" | "form">(createPrefill ? "form" : "list");
  const [editingId, setEditingId] = useState("");
  const [address, setAddress] = useAddressValues(PEOPLE_LIST_PARAMS);
  const search = useDebouncedText(address.q, (q) => setAddress({ q }));
  const query = address.q;

  const [name, setName] = useState(createPrefill);
  const [slug, setSlug] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [visibility, setVisibility] = useState<PersonVisibility>("public");
  const [password, setPassword] = useState("");
  const [editingHasPassword, setEditingHasPassword] = useState(false);
  const [editingRemovalApprovedAt, setEditingRemovalApprovedAt] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<string | null>(null);
  const [openedWith, setOpenedWith] = useState<PersonFields>({ ...NO_PERSON, name: createPrefill });
  const changed = useRecordChangedDialog(() => setBanner(null));
  const usage = useMediaUsageDialog(() => setBanner(null));
  const confirmation = useConfirmDialog(() => setBanner(null));
  useUnsavedEdits(mode === "form" && formChanged({ name, slug, bio, avatarUrl, visibility, password }, openedWith));

  const latestAvatarUrl = useLatest(avatarUrl);

  const actionBusy = saving || Boolean(deletingId);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) =>
      `${item.name} ${item.slug} ${item.bio ?? ""}`.toLowerCase().includes(q)
    );
  }, [items, query]);

  function resetForm() {
    setEditingId("");
    setName("");
    setSlug("");
    setBio("");
    setAvatarUrl("");
    setVisibility("public");
    setPassword("");
    setEditingHasPassword(false);
    setEditingRemovalApprovedAt(null);
    setOpenedWith(NO_PERSON);
  }

  // Opening a form keeps the list's place (lib/client/list-return.ts) and starts the form at the top.
  function showForm(rowId: string | null, row: Element | null) {
    leaveList(PEOPLE_LIST, query, rowId, row);
    setMode("form");
    window.scrollTo(0, 0);
  }

  function openCreate() {
    if (actionBusy) return;
    resetForm();
    showForm(null, null);
  }

  function discardCurrentAvatar() {
    if (latestAvatarUrl.current) cleanupUploadedAsset({ url: latestAvatarUrl.current });
  }

  function uploadAvatar(u: { secureUrl: string }) {
    discardCurrentAvatar();
    setAvatarUrl(u.secureUrl);
  }

  function clearAvatar() {
    discardCurrentAvatar();
    setAvatarUrl("");
  }

  function fill(item: PersonItem) {
    setEditingId(item.id);
    setName(item.name);
    setSlug(item.slug);
    setBio(item.bio ?? "");
    setAvatarUrl(item.avatarUrl ?? "");
    setVisibility(toVisibility(item));
    setPassword("");
    setEditingHasPassword(item.hasPassword);
    setEditingRemovalApprovedAt(item.removalApprovedAt);
    setEditingVersion(item.updatedAt);
    setOpenedWith({
      name: item.name,
      slug: item.slug,
      bio: item.bio ?? "",
      avatarUrl: item.avatarUrl ?? "",
      visibility: toVisibility(item),
      password: "",
    });
  }

  function openEdit(item: PersonItem, event: MouseEvent<HTMLElement>) {
    if (actionBusy) return;
    fill(item);
    showForm(item.id, rowElement(event.currentTarget));
  }

  function backToList() {
    if (actionBusy) return;
    resetForm();
    setMode("list");
  }

  async function save() {
    if (saving) return;

    setBanner(null);

    if (!name.trim()) {
      setBanner({ type: "err", text: "Name is required." });
      return;
    }

    if (!avatarUrl.trim()) {
      setBanner({ type: "err", text: "Avatar is required." });
      return;
    }

    if (visibility === "private" && !editingHasPassword && !password.trim()) {
      setBanner({ type: "err", text: "Set a password for a password-protected profile." });
      return;
    }

    setSaving(true);
    setBanner({ type: "info", text: editingId ? "Updating person profile…" : "Creating person profile…" });

    const payload = {
      name: name.trim(),
      slug: slug.trim(),
      bio: bio.trim(),
      avatarUrl: avatarUrl.trim(),
      isPublic: visibility !== "hidden",
      isPrivate: visibility === "private",
      password: password.trim(),
    };

    try {
      const saved = editingId
        ? await saveGuarded(
            editingVersion,
            (expected) => savePersonWithUsageCheck(editingId, payload, usage.ask, expected),
            changed.ask,
            (current: PersonItem) => current.updatedAt,
            (current: PersonItem) => {
              setItems((prev) => prev.map((x) => (x.id === current.id ? current : x)));
              fill(current);
            }
          )
        : await savePerson("", payload);
      if (!saved) return setBanner(null);
      const { item, deliveryError } = saved;

      // An edited profile keeps its place in the list; a new one goes first, as the list orders them.
      setItems((prev) =>
        prev.some((x) => x.id === item.id) ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev]
      );
      returnToRow(PEOPLE_LIST, item.id, { newRow: !editingId });
      setBanner(
        deliveryError
          ? { type: "err", text: `Person ${editingId ? "updated" : "created"}. ${deliveryError}` }
          : { type: "ok", text: editingId ? "Person updated." : "Person created." }
      );
      resetForm();
      setMode("list");
    } catch (e: unknown) {
      setBanner({ type: "err", text: errorMessage(e, "Save failed.") });
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    if (deletingId) return;

    const name = items.find((x) => x.id === id)?.name || "Unnamed";
    if (!(await confirmation.ask(deleteQuestion(`“${name}”`)))) return;

    setDeletingId(id);
    setBanner({ type: "info", text: "Deleting person profile…" });

    try {
      await deletePerson(id);
      setItems((prev) => prev.filter((x) => x.id !== id));
      setBanner({ type: "ok", text: "Person deleted." });

      if (editingId === id) {
        resetForm();
        setMode("list");
      }
    } catch (e: unknown) {
      setBanner({ type: "err", text: errorMessage(e, "Delete failed.") });
    } finally {
      setDeletingId("");
    }
  }

  // Resolves true once it has run, so the list clears its selection then — and keeps it when cancelled.
  async function bulkRemove(ids: string[]) {
    if (bulkBusy || ids.length === 0) return false;
    if (!(await confirmation.ask(deleteQuestion(countOf(ids.length, "profile"))))) return false;
    setBulkBusy(true);
    setBanner({ type: "info", text: "Deleting selected profiles…" });
    const result = await runBulkAction(ids, deletePerson);
    setItems((prev) => prev.filter((x) => !result.okIds.includes(x.id)));
    const labelOf = (id: string) => items.find((x) => x.id === id)?.name || "Person";
    setBanner({ type: result.failed ? "err" : "ok", text: bulkResultText(result, "deleted", labelOf) });
    setBulkBusy(false);
    return true;
  }

  return {
    items: filtered,
    view: query,
    searchText: search.text,
    setSearchText: search.setText,
    clearSearch: search.clear,
    saving,
    deletingId,
    bulkBusy,
    bulkRemove,
    actionBusy,
    banner,
    mode,
    editingId,
    name,
    slug,
    bio,
    avatarUrl,
    visibility,
    password,
    editingHasPassword,
    editingRemovalApprovedAt,
    setName,
    setSlug,
    setBio,
    setAvatarUrl,
    uploadAvatar,
    clearAvatar,
    setVisibility,
    setPassword,
    openCreate,
    openEdit,
    backToList,
    save,
    remove,
    changedDialog: changed.dialog,
    usageDialog: usage.dialog,
    confirmDialog: confirmation.dialog,
  };
}
