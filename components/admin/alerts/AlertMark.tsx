import { ShieldAlert, TriangleAlert } from "lucide-react";
import type { AlertSeverity } from "@/lib/alerts";
import { cn } from "@/lib/utils";
import { SEVERITY_TEXT } from "./alert-view";

/** An alert's mark: a red shield (serious), a yellow triangle (to look at) or a dot (news), with a dot of its own while
 * unread — the news dot filled. */
export function AlertMark({ severity, unread = false, className }: { severity: AlertSeverity; unread?: boolean; className?: string }) {
  if (severity === "news") {
    return (
      <span className={cn("flex size-4 items-center justify-center", className)} aria-hidden="true">
        <span className={cn("size-2 rounded-full", unread ? "bg-foreground" : "bg-border")} />
      </span>
    );
  }
  const Icon = severity === "serious" ? ShieldAlert : TriangleAlert;
  return (
    <span className={cn("relative flex size-4 shrink-0", className)} aria-hidden="true">
      <Icon className={cn("size-4", SEVERITY_TEXT[severity])} />
      {unread ? <span className="absolute -right-1 -top-1 size-2 rounded-full bg-foreground ring-2 ring-background" /> : null}
    </span>
  );
}
