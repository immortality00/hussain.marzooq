import { AdminProcessingPill } from "@/components/admin/action-feedback/AdminActionFeedback";
import { adminButtonClasses } from "@/components/admin/AdminButton";
import { ReviewDecisionButtons } from "./ReviewDecisionButtons";
import { countOf } from "@/lib/plural";
import { PlaceBadge } from "@/components/admin/alerts/place";
import {
  type TestimonialItem,
  identityLine,
  formatDate,
  renderStars,
  Avatar,
  StatusPill,
} from "./TestimonialShared";

export function ReviewRow({
  item,
  updating,
  deleting,
  onInspect,
  onSetApproval,
  onNotSpam,
  onDelete,
}: {
  item: TestimonialItem;
  updating: boolean;
  deleting: boolean;
  onInspect: (item: TestimonialItem) => void;
  onSetApproval: (id: string, value: boolean) => void;
  onNotSpam: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const metaLine = identityLine(item);
  const actionBusy = updating || deleting;

  return (
    <article
      className={`rounded-[1.6rem] bg-(--glass-card) p-4 ring-1 ring-border/45 transition-opacity ${
        actionBusy ? "pointer-events-none opacity-60" : ""
      }`}
    >
      <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-start">
        <button type="button" onClick={() => onInspect(item)} className="min-w-0 text-left">
          <div className="flex gap-4">
            <Avatar name={item.name} profilePhotoUrl={item.profilePhotoUrl} />
            <div className="min-w-0 flex-1 wrap-anywhere">
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-sm font-medium">{item.name}</div>
                <StatusPill item={item} />
                {actionBusy ? (
                  <AdminProcessingPill text={deleting ? "Deleting" : "Processing"} />
                ) : null}
              </div>
              {metaLine ? (
                <div className="mt-1 text-xs text-muted-foreground">{metaLine}</div>
              ) : null}
              <div className="mt-1 text-xs text-muted-foreground">{item.email || "No email"}</div>
              <div className="mt-2 text-sm text-amber-400">{renderStars(item.rating)}</div>
              <div className="mt-2 line-clamp-3 text-sm leading-6 text-muted-foreground">
                {item.review}
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                <span>
                  {countOf(item.photoUrls.length, "photo")}
                </span>
                <span>·</span>
                <span>Submitted {formatDate(item.createdAt)}</span>
              </div>
            </div>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <PlaceBadge page="/admin/testimonials" row={item.id} />
          <button
            type="button"
            onClick={() => onInspect(item)}
            disabled={actionBusy}
            className={adminButtonClasses("default", "md")}
          >
            Inspect
          </button>
          <ReviewDecisionButtons
            item={item}
            updating={updating}
            deleting={deleting}
            onSetApproval={onSetApproval}
            onNotSpam={onNotSpam}
            onDelete={onDelete}
          />
        </div>
      </div>
    </article>
  );
}
