"use client";

import { useRef, useState } from "react";
import { adminButtonClasses } from "@/components/admin/AdminButton";
import type { CloudinaryUploaded } from "@/components/shared/upload/CloudinaryUploadButton";
import { uploadFileToCloudinary, type UploadTarget } from "@/lib/client/cloudinary-direct-upload";
import type { PreparedFile } from "@/lib/client/photo-upload";
import { errorMessage } from "@/lib/error-message";
import { uploadFailureMessage, type UploadFailure } from "@/components/shared/upload/upload-failures";
import { leftAsItIs, namesByReason } from "./upload-notes";
import { UploadNote } from "./UploadNote";

export type CloudinaryUploadedFile = CloudinaryUploaded & {
  originalFilename: string;
};

export type UploadRun = { total: number; failed: number; finished: boolean };

export function CloudinaryMultiUploadButton({
  folder,
  accept = "image/*,video/*",
  label = "Choose files",
  disabled = false,
  maxFiles = 50,
  target,
  className = adminButtonClasses("default", "md"),
  prepare,
  onUploaded,
  onError,
  onRunChange,
}: {
  folder: string;
  accept?: string;
  label?: string;
  disabled?: boolean;
  maxFiles?: number;
  target?: UploadTarget;
  className?: string;
  /** What is done to each file before it goes up (the admin's photo details); the ones left as they are are named. */
  prepare?: (file: File) => Promise<PreparedFile>;
  onUploaded: (files: CloudinaryUploadedFile[]) => void;
  onError?: (message: string) => void;
  onRunChange?: (run: UploadRun) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [left, setLeft] = useState<{ name: string; reason: string }[]>([]);

  async function handleFiles(fileList: FileList) {
    const files = Array.from(fileList).slice(0, maxFiles);
    if (files.length === 0) return;

    setProgress({ done: 0, total: files.length });
    onRunChange?.({ total: files.length, failed: 0, finished: false });
    const failures: UploadFailure[] = [];
    setLeft([]);

    for (const file of files) {
      try {
        const ready = await prepare?.(file);
        const uploaded = await uploadFileToCloudinary(ready?.file ?? file, folder, target);
        const reason = ready?.left;
        if (reason) setLeft((files) => [...files, { name: file.name, reason }]);
        onUploaded([{ ...uploaded, originalFilename: file.name }]);
      } catch (error) {
        failures.push({ name: file.name, reason: errorMessage(error, "Upload failed.") });
      } finally {
        setProgress((prev) => (prev ? { ...prev, done: prev.done + 1 } : prev));
      }
    }

    setProgress(null);
    if (inputRef.current) inputRef.current.value = "";
    onRunChange?.({ total: files.length, failed: failures.length, finished: true });

    const message = uploadFailureMessage(files.length, failures);
    if (message) onError?.(message);
  }

  const busy = progress !== null;

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple
        className="hidden"
        onChange={(event) => {
          const files = event.target.files;
          if (files && files.length) void handleFiles(files);
        }}
      />
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => inputRef.current?.click()}
        className={className}
      >
        {busy ? `Uploading ${progress?.done}/${progress?.total}…` : label}
      </button>
      <UploadNote lines={namesByReason(left).map(([reason, names]) => leftAsItIs(names, reason))} />
    </>
  );
}
