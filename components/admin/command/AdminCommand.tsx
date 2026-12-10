"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { ModalPortal } from "@/components/shared/ModalPortal";
import { adminButtonClasses } from "@/components/admin/AdminButton";
import { HoverLabel } from "@/components/admin/HoverLabel";
import { useAdminData } from "@/hooks/useAdminData";
import { useAdminNavigate } from "@/hooks/useAdminNavigate";
import { cn } from "@/lib/utils";
import { searchAdmin, type CommandResult } from "./search-admin";

function Palette({ onClose, onPick }: { onClose: () => void; onPick: (href: string) => void }) {
  const data = useAdminData();
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const results = useMemo(() => searchAdmin(text, data), [text, data]);
  const current = Math.min(active, Math.max(results.length - 1, 0));

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + results.length) % Math.max(results.length, 1));
    } else if (event.key === "Enter" && results[current]) {
      event.preventDefault();
      onPick(results[current].href);
    }
  }

  return (
    <ModalPortal
      onClose={onClose}
      label="Search the admin"
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/40 px-3 pt-[10vh]"
    >
      <div
        className="hm-glass-float w-full max-w-xl overflow-hidden rounded-[2rem]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b px-5">
          <Search size={18} className="shrink-0 text-muted-foreground" aria-hidden />
          <input
            data-autofocus
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search the admin…"
            aria-label="Search the admin"
            className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
          />
          <kbd className="hidden rounded-md border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground md:inline">esc</kbd>
        </div>
        <div role="listbox" aria-label="Results" className="max-h-[60vh] overflow-y-auto p-2">
          {results.length === 0 ? <div className="px-3 py-6 text-sm text-muted-foreground">No matches.</div> : null}
          {results.map((result: CommandResult, index) => {
            const heading = results[index - 1]?.group !== result.group ? result.group : null;
            const Icon = result.icon;
            return (
              <div key={result.key}>
                {heading ? (
                  <div className="px-3 pt-3 pb-1 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{heading}</div>
                ) : null}
                <button
                  type="button"
                  role="option"
                  aria-selected={index === current}
                  onMouseMove={() => setActive(index)}
                  onClick={() => onPick(result.href)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-sm",
                    index === current ? "hm-command-active" : "text-foreground",
                  )}
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent">
                    <Icon size={16} strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block wrap-anywhere">{result.label}</span>
                    {result.detail ? <span className="block text-xs text-muted-foreground wrap-anywhere">{result.detail}</span> : null}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </ModalPortal>
  );
}

/** The search button in the admin's top bar, and ⌘K (Ctrl+K) from anywhere in the admin. */
export function AdminCommand() {
  const [open, setOpen] = useState(false);
  const { navigate, navigationCover } = useAdminNavigate();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((now) => !now);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <HoverLabel label="Search ⌘K" side="bottom">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Search the admin"
          aria-keyshortcuts="Meta+K Control+K"
          className={adminButtonClasses("ghost", "sm", "px-2.5")}
        >
          <Search size={15} aria-hidden />
        </button>
      </HoverLabel>
      {open ? (
        <Palette
          onClose={() => setOpen(false)}
          onPick={(href) => {
            setOpen(false);
            navigate(href);
          }}
        />
      ) : null}
      {navigationCover}
    </>
  );
}
