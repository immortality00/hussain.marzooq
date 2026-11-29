"use client";

import { useEffect, useMemo, useState } from "react";
import { adminButtonClasses } from "@/components/admin/AdminButton";
import { MINT_FILE_RULES } from "@/lib/nft/mint-fields";

const ACCEPT = MINT_FILE_RULES.artifact.mimeTypes.join(",");
const MB = 1024 * 1024;

/** The artwork's original, picked once and held in the browser until Save: IPFS and the site copy come from it. */
export function NftFileField({ file, onFile }: { file: File | null; onFile: (file: File | null) => void }) {
  const [error, setError] = useState<string | null>(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function pick(next: File | undefined) {
    if (!next) return;
    if (!MINT_FILE_RULES.artifact.mimeTypes.includes(next.type)) {
      setError("Use a JPEG, PNG, WebP, TIFF or GIF image, or an MP4 or MOV video.");
      return;
    }
    if (next.size > MINT_FILE_RULES.artifact.maxBytes) {
      setError("The original can be up to 100 MB.");
      return;
    }
    setError(null);
    onFile(next);
  }

  return (
    <div className="space-y-3">
      <label className={adminButtonClasses("default", "md", "cursor-pointer")}>
        {file ? "Choose another file" : "Choose the original"}
        <input type="file" accept={ACCEPT} className="sr-only" onChange={(event) => pick(event.target.files?.[0])} />
      </label>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {file && preview ? (
        <div className="rounded-2xl border p-3">
          <p className="text-xs text-muted-foreground wrap-anywhere">
            {file.name} · {(file.size / MB).toFixed(1)} MB
          </p>
          <div className="mt-3 overflow-hidden rounded-2xl border bg-muted">
            {file.type.startsWith("video/") ? (
              <video className="max-h-96 w-full object-contain" src={preview} controls muted playsInline />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- a local file the browser holds, not a site image
              <img src={preview} alt="The original" className="max-h-96 w-full object-contain" />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
