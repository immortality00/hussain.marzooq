"use client";

import { Check, ChevronRight, type LucideIcon } from "lucide-react";
import { AdminCard } from "@/components/admin/AdminCard";
import { AdminLink } from "@/components/admin/AdminLink";
import { SEVERITY_TEXT } from "@/components/admin/alerts/alert-view";
import { RollingNumber } from "@/components/shared/RollingNumber";
import type { AlertSeverity } from "@/lib/alerts";
import { cn } from "@/lib/utils";

/** A row: how many unread alerts of one kind (or, for pages switched off, how many), coloured by the most serious of
 * them — red, yellow, or none for news alone — and grey at 0. */
export type AttentionItem = { icon: LucideIcon; label: string; count: number; href: string; tone?: AlertSeverity };

/** Every kind of alert in two columns — the watch's, then what waits on the site — each with its number, 0 included,
 * and "All clear." in the title row when every one is 0. */
export function NeedsAttention({ columns }: { columns: AttentionItem[][] }) {
  const clear = columns.every((column) => column.every((item) => item.count === 0));
  const waiting = columns.flat().filter((item) => item.count > 0);
  const quiet = columns.flat().filter((item) => item.count === 0);
  return (
    <AdminCard
      title="Needs attention"
      action={
        clear ? (
          <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <Check className="size-4" aria-hidden="true" />
            All clear.
          </span>
        ) : null
      }
    >
      {/* A phone: a tile for each kind with something waiting, three across; the kinds at 0 as small grey chips. */}
      <div className="space-y-2 p-1.5 sm:hidden">
        {waiting.length ? (
          <div className="grid grid-cols-3 gap-1.5">
            {waiting.map((item) => (
              <AttentionTile key={item.label} {...item} />
            ))}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-1.5 px-1 pb-1">
          {quiet.map((item) => (
            <AttentionChip key={item.label} {...item} />
          ))}
        </div>
      </div>
      <div className="hidden p-1.5 sm:grid sm:grid-cols-2">
        {columns.map((column, index) => (
          <div key={index}>
            {column.map((item) => (
              <AttentionRow key={item.label} {...item} />
            ))}
          </div>
        ))}
      </div>
    </AdminCard>
  );
}

function AttentionTile({ icon: Icon, label, count, href, tone: severity = "warning" }: AttentionItem) {
  const tone = count ? SEVERITY_TEXT[severity] : "text-muted-foreground";
  return (
    <AdminLink
      href={href}
      className="hm-press hm-press-quick flex min-h-20 flex-col justify-between gap-2 rounded-xl bg-accent p-2.5 text-xs"
    >
      <span className="flex items-center justify-between gap-1">
        <Icon className={cn("size-4 shrink-0", tone)} aria-hidden="true" />
        <RollingNumber value={count} className={cn("font-mono text-lg font-semibold leading-none", tone)} />
      </span>
      <span className="leading-snug wrap-anywhere">{label}</span>
    </AdminLink>
  );
}

function AttentionChip({ icon: Icon, label, count, href }: AttentionItem) {
  return (
    <AdminLink
      href={href}
      className="hm-press hm-press-quick inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs text-muted-foreground"
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
      <span className="font-mono">{count}</span>
    </AdminLink>
  );
}

function AttentionRow({ icon: Icon, label, count, href, tone: severity = "warning" }: AttentionItem) {
  const tone = count ? SEVERITY_TEXT[severity] : "text-muted-foreground";
  return (
    <AdminLink
      href={href}
      className="group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-colors hover:bg-accent/40"
    >
      <Icon className={cn("size-4 shrink-0", tone)} aria-hidden="true" />
      <span className={cn("min-w-0 flex-1 wrap-anywhere", count ? null : "text-muted-foreground")}>{label}</span>
      <RollingNumber value={count} className={cn("font-mono text-base font-semibold", tone)} />
      <ChevronRight
        className={cn(
          "size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5",
          count ? null : "invisible"
        )}
        aria-hidden="true"
      />
    </AdminLink>
  );
}

export type LibraryCount = { label: string; value: number; href: string };
export type LibraryCategory = LibraryCount & { icon: LucideIcon };

/** The library in two lines: every list's size, each opening its list, then the media by category with how many are
 * public, scheduled and hidden. */
export function Library({ counts, categories, visibility }: { counts: LibraryCount[]; categories: LibraryCategory[]; visibility: string }) {
  return (
    <AdminCard title="Library">
      <div className="grid grid-cols-3 lg:grid-cols-6">
        {counts.map((count) => (
          <AdminLink
            key={count.label}
            href={count.href}
            className="min-w-0 px-2 py-3 text-center transition-colors hover:bg-accent/40"
          >
            <RollingNumber value={count.value} className="flex justify-center font-mono text-xl font-semibold tracking-tight" />{" "}
            <span className="block text-xs text-muted-foreground wrap-anywhere">{count.label}</span>
          </AdminLink>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t px-5 py-2.5 text-sm">
        {categories.map(({ icon: Icon, ...category }) => (
          <AdminLink
            key={category.label}
            href={category.href}
            className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            <Icon className="size-3.5" aria-hidden="true" />
            <span>{category.label}</span>{" "}
            <RollingNumber value={category.value} className="font-mono text-foreground" />
          </AdminLink>
        ))}
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground sm:ml-auto">{visibility}</span>
      </div>
    </AdminCard>
  );
}
