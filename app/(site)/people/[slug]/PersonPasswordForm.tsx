"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/shared/Button";
import { FormStatus, type FormStatusState } from "@/components/shared/FormStatus";
import { PersonStateCard } from "@/components/people/PersonStateCard";
import { unlockedPersonPath } from "@/lib/person-paths";

export default function PersonPasswordForm({
  slug,
  name,
  bio,
  avatarUrl,
}: {
  slug: string;
  name: string;
  bio: string | null;
  avatarUrl: string | null;
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<FormStatusState>(null);
  const [loading, setLoading] = useState(false);

  async function submit() {
    setStatus(null);
    if (!password.trim()) {
      setStatus({ type: "err", text: "Password is required." });
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/people/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, password }),
      });

      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string };
      if (!res.ok || !data?.ok) {
        setStatus({ type: "err", text: data?.error ?? "Access failed." });
        setLoading(false);
        return;
      }

      // The public page is cached for everyone; the work opens on its own page.
      router.replace(unlockedPersonPath(slug));
    } catch {
      setStatus({ type: "err", text: "Access failed." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <PersonStateCard name={name} avatarUrl={avatarUrl}>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        {bio || "This profile is private. Enter the password to view it."}
      </p>

      <div className="mt-6 space-y-3">
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void submit();
          }}
          placeholder="Enter password"
          aria-label="Password"
          className="w-full rounded-xl border bg-background px-3 py-2 text-base outline-none focus:ring-2 focus:ring-ring md:text-sm"
        />

        <FormStatus status={status} />

        <Button
          variant="solid"
          disabled={loading}
          onClick={() => void submit()}
          className="w-full justify-center"
        >
          {loading ? "Opening..." : "Open profile"}
        </Button>
      </div>
    </PersonStateCard>
  );
}
