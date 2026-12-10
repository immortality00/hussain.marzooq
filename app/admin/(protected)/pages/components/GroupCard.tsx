"use client";

import type { LucideIcon } from "lucide-react";

export type GroupTint = "visibility" | "header" | "seo" | "sections" | "image";

const ICON_TINTS: Record<GroupTint, string> = {
  visibility: "text-sky-600 dark:text-sky-400",
  header: "text-violet-600 dark:text-violet-400",
  seo: "text-amber-600 dark:text-amber-400",
  sections: "text-emerald-600 dark:text-emerald-400",
  image: "text-rose-600 dark:text-rose-400",
};

export function GroupCard({
  icon: Icon,
  label,
  tint,
  children,
}: {
  icon: LucideIcon;
  label: string;
  tint: GroupTint;
  children: React.ReactNode;
}) {
  return (
    <div className="hm-glass-card space-y-3 rounded-2xl border p-4">
      <p
        className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] ${ICON_TINTS[tint]}`}
      >
        <Icon className="h-3.5 w-3.5" />
        {label}
      </p>
      {children}
    </div>
  );
}
