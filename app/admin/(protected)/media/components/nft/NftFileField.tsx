"use client";

import { useState } from "react";
import { adminButtonClasses } from "@/components/admin/AdminButton";
import { isZip, readArtworkZip } from "@/lib/client/artwork-zip";
import { errorMessage } from "@/lib/error-message";
import { MINT_FILE_RULES } from "@/lib/nft/mint-fields";
import { OriginalPreview } from "./OriginalPreview";

const ACCEPT = [...MINT_FILE_RULES.artifact.mimeTypes, ".zip", "application/zip"].join(",");
const MB = 1024 * 1024;
const sized = (file: File) => `${file.name} · ${(file.size / MB).toFixed(1)} MB`;

/**
 * The artwork's original, picked once and held in the browser until Save: IPFS and the site copy come from it. A .zip
 * is an interactive artwork: its page and its cover, which stands for it everywhere it doesn't play.
 */
export function NftFileField({
  file,
  page,
  onPick,
}: {
  file: File | null;
  page: File | null;
  onPick: (file: File | null, page?: File | null) => void;
}) {
  const [error, setError] = useState<string | null>(null);

  async function pick(input: HTMLInputElement) {
    const next = input.files?.[0];
    // The same file chosen again after a change on the disk is a new choice.
    input.value = "";
    if (!next) return;
    if (isZip(next)) {
      try {
        const artwork = await readArtworkZip(next);
        setError(null);
        onPick(artwork.cover, artwork.page);
      } catch (problem) {
        setError(errorMessage(problem, "The .zip could not be opened."));
      }
      return;
    }
    if (!MINT_FILE_RULES.artifact.mimeTypes.includes(next.type)) {
      setError("Use a JPEG, PNG, WebP, TIFF or GIF image, an MP4 or MOV video, or a .zip for an interactive artwork.");
      return;
    }
    if (next.size > MINT_FILE_RULES.artifact.maxBytes) {
      setError("The original can be up to 100 MB.");
      return;
    }
    setError(null);
    onPick(next);
  }

  return (
    <div className="space-y-3">
      <label className={adminButtonClasses("default", "md", "cursor-pointer")}>
        {file ? "Choose another file" : "Choose the original"}
        <input type="file" accept={ACCEPT} className="sr-only" onChange={(event) => void pick(event.target)} />
      </label>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {file ? (
        <div className="rounded-2xl border p-3">
          <p className="text-xs text-muted-foreground wrap-anywhere">
            {page ? `Interactive · ${sized(page)} · ${sized(file)}` : sized(file)}
          </p>
          <div className="mt-3 overflow-hidden rounded-2xl border bg-muted">
            <OriginalPreview file={file} alt={page ? "The cover" : "The original"} className="max-h-96 w-full object-contain" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
