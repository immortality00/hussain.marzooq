import { Trash2 } from "lucide-react";
import { AdminButton } from "@/components/admin/AdminButton";
import { HoverLabel } from "@/components/admin/HoverLabel";
import type { PushDevice } from "@/lib/push-subscription";

function formatDate(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function PushDeviceList({
  devices,
  busy,
  onRemove,
}: {
  devices: PushDevice[];
  busy: boolean;
  onRemove: (id: string) => void;
}) {
  if (devices.length === 0) return null;

  return (
    <div className="divide-y rounded-xl border">
      {devices.map((device) => (
        <div key={device.id} className="flex items-center gap-3 px-3 py-1.5">
          <span className="min-w-0 flex-1 wrap-anywhere">{device.label}</span>
          <span className="shrink-0 font-mono text-xs text-muted-foreground">{formatDate(device.createdAt)}</span>
          <HoverLabel label={`Remove ${device.label}`} side="left" className="shrink-0">
            <AdminButton
              size="xs"
              variant="ghost"
              aria-label={`Remove ${device.label}`}
              onClick={() => onRemove(device.id)}
              disabled={busy}
            >
              <Trash2 className="size-3.5" />
            </AdminButton>
          </HoverLabel>
        </div>
      ))}
    </div>
  );
}
