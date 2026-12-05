"use client";

import { useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { adminFieldShellClasses } from "@/components/admin/admin-input";
import { HoverLabel } from "@/components/admin/HoverLabel";

export function TagsInput({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState("");

  function add(raw: string) {
    const tag = raw.trim();
    if (!tag || value.includes(tag)) {
      setDraft("");
      return;
    }
    onChange([...value, tag]);
    setDraft("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(draft);
    } else if (e.key === "Backspace" && !draft && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  }

  return (
    <div className={adminFieldShellClasses("flex flex-wrap items-center gap-2 px-3 py-2")}>
      {value.map((tag) => (
        <span
          key={tag}
          className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs"
        >
          {tag}
          <HoverLabel label={`Remove ${tag}`}>
            <button
              type="button"
              aria-label={`Remove ${tag}`}
              onClick={() => onChange(value.filter((t) => t !== tag))}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          </HoverLabel>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => add(draft)}
        placeholder={value.length ? "" : "Add a tag and press Enter"}
        className="min-w-32 flex-1 bg-transparent py-1 outline-none"
      />
    </div>
  );
}
