"use client";

import Image from "next/image";
import { useAdminData } from "@/hooks/useAdminData";
import { heroPhotosOf } from "@/lib/hero-photos";

/** Behind the admin's glass: the homepage hero's first photo, blurred once (a still layer). No photo: the plain
 * background. Until the admin data arrives there is none either, so nothing jumps in on a cold open. */
export function AdminBackdrop() {
  const sections = useAdminData()?.pages.sections;
  const photo = sections ? heroPhotosOf((sections.home as { hero?: unknown } | undefined)?.hero)[0] : undefined;
  return (
    <div aria-hidden className="hm-admin-backdrop pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {photo ? <Image src={photo.url} alt="" fill sizes="384px" className="hm-admin-backdrop-photo object-cover" /> : null}
      <div className="hm-admin-backdrop-tint absolute inset-0" />
    </div>
  );
}
