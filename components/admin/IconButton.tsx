"use client";

import type { MouseEvent, ReactNode } from "react";
import { HoverLabel } from "@/components/admin/HoverLabel";

/** A square icon button at the end of a list row (archive, restore, delete), named by its hover label. */
export function IconButton({
  title,
  tone = "default",
  disabled = false,
  children,
  onClick,
}: {
  title: string;
  tone?: "default" | "danger";
  disabled?: boolean;
  children: ReactNode;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void | Promise<void>;
}) {
  return (
    <HoverLabel label={title} side="left">
      <button
        type="button"
        aria-label={title}
        disabled={disabled}
        onClick={onClick}
        className={[
          "inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:cursor-not-allowed disabled:opacity-60",
          tone === "danger"
            ? "hover:border-rose-500/30 hover:bg-rose-500/10"
            : "hover:bg-accent",
        ].join(" ")}
      >
        {children}
      </button>
    </HoverLabel>
  );
}
