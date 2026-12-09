import { adminButtonClasses } from "@/components/admin/AdminButton";
import type { TestimonialItem } from "./TestimonialShared";

/** A review's decision buttons, in its row and in its window: Not spam (Suspected spam) or Approve / Unapprove, then
 *  Delete. */
export function ReviewDecisionButtons({
  item,
  updating,
  deleting,
  onSetApproval,
  onNotSpam,
  onDelete,
}: {
  item: TestimonialItem;
  updating: boolean;
  deleting: boolean;
  onSetApproval: (id: string, value: boolean) => void;
  onNotSpam: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const busy = updating || deleting;

  return (
    <>
      {item.suspectedSpam ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => onNotSpam(item.id)}
          className={adminButtonClasses("solid", "md")}
        >
          {updating ? "Moving…" : "Not spam"}
        </button>
      ) : item.isApproved ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => onSetApproval(item.id, false)}
          className={adminButtonClasses("warning", "md")}
        >
          {updating ? "Unapproving…" : "Unapprove"}
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => onSetApproval(item.id, true)}
          className={adminButtonClasses("solid", "md")}
        >
          {updating ? "Approving…" : "Approve"}
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => onDelete(item.id)}
        className={adminButtonClasses("danger", "md")}
      >
        {deleting ? "Deleting…" : "Delete"}
      </button>
    </>
  );
}
