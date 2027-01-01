"use client";

import { useRef, useState } from "react";
import { adminButtonClasses } from "@/components/admin/AdminButton";
import { uploadFileToCloudinary, type CloudinaryUploaded } from "@/lib/client/cloudinary-direct-upload";
import type { PreparedFile } from "@/lib/client/photo-upload";
import { leftAsItIs } from "./upload-notes";
import { UploadNote } from "./UploadNote";

export type { CloudinaryUploaded };

export function CloudinaryUploadButton({
  folder,
  accept = "image/*,video/*",
  label = "Choose file",
  disabled = false,
  prepare,
  filled = true,
  onUploaded,
  onError,
}: {
  folder: string;
  accept?: string;
  label?: string;
  disabled?: boolean;
  /** What is done to the file before it goes up (the admin's photo details), said under the button afterwards. */
  prepare?: (file: File) => Promise<PreparedFile>;
  /** Off once the uploaded file is cleared: what was said of it goes with it. */
  filled?: boolean;
  onUploaded: (uploaded: CloudinaryUploaded) => void;
  onError?: (message: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function handleFile(file: File) {
    setBusy(true);
    setNote(null);
    try {
      const ready = await prepare?.(file);
      const uploaded = await uploadFileToCloudinary(ready?.file ?? file, folder);
      onUploaded(uploaded);
      setNote(ready?.left ? leftAsItIs([file.name], ready.left) : (ready?.done ?? null));
    } catch (error) {
      onError?.(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => inputRef.current?.click()}
        className={adminButtonClasses("default", "md")}
      >
        {busy ? "Uploading…" : label}
      </button>
      <UploadNote lines={filled && note ? [note] : []} />
    </>
  );
}
