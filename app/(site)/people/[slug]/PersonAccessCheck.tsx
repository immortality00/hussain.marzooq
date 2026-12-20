"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { unlockedPersonPath } from "@/lib/person-paths";

// The lock page is cached and the same for everyone, so it asks once whether this
// browser already unlocked the profile (its cookie is httpOnly), and if so opens the
// unlocked page in its place. A visitor who unlocked it before never retypes the password.
export function PersonAccessCheck({ slug }: { slug: string }) {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    fetch("/api/people/access/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { unlocked?: boolean } | null) => {
        if (!cancelled && data?.unlocked === true) router.replace(unlockedPersonPath(slug));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [router, slug]);

  return null;
}
