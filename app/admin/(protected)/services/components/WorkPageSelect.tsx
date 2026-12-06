"use client";

import { useMemo } from "react";
import { useAdminSlice } from "@/hooks/useAdminData";
import { adminInputClasses } from "@/components/admin/admin-input";
import { cn } from "@/lib/utils";
import { DISCIPLINES } from "@/lib/disciplines";
import { WORK_PAGE_DISCIPLINES, defaultWorkPage, workPageOf } from "@/lib/service-work-page";

const LABEL = Object.fromEntries(DISCIPLINES.map((d) => [d.slug, d.label]));

/**
 * Where the service page's "See photos / See videos" button goes: the category's main page by default, or one of
 * the tag pages that show work right now, listed as "category/slug".
 */
export function WorkPageSelect({
  category,
  value,
  onChange,
  className,
}: {
  category: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const [tags] = useAdminSlice("mediaTags");

  const groups = useMemo(
    () =>
      WORK_PAGE_DISCIPLINES.map((discipline) => ({
        discipline,
        values: tags
          .filter((tag) => tag.isActive && tag.pages.includes(discipline))
          .map((tag) => workPageOf(discipline, tag.slug)),
      })).filter((group) => group.values.length > 0),
    [tags]
  );

  const listed = value === "" || groups.some((group) => group.values.includes(value));

  return (
    <label className={cn("text-sm", className)}>
      <div className="mb-1 text-muted-foreground">See photos / videos goes to</div>
      <select value={value} onChange={(event) => onChange(event.target.value)} className={adminInputClasses()}>
        <option value="">{defaultWorkPage(category)} (default)</option>
        {listed ? null : <option value={value}>{value} (no page)</option>}
        {groups.map((group) => (
          <optgroup key={group.discipline} label={LABEL[group.discipline]}>
            {group.values.map((page) => (
              <option key={page} value={page}>
                {page}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
