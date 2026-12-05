import { Pencil } from "lucide-react";
import { adminButtonClasses } from "@/components/admin/AdminButton";
import { HoverLabel } from "@/components/admin/HoverLabel";

export function EditLineButton({
  label,
  disabled,
  focusOnMount,
  onClick,
}: {
  label: string;
  disabled: boolean;
  focusOnMount: boolean;
  onClick: () => void;
}) {
  return (
    <HoverLabel label={label} side="left" className="-my-1.5 ml-auto shrink-0">
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        autoFocus={focusOnMount}
        onClick={onClick}
        className={adminButtonClasses("ghost", "xs", "size-8 p-0 text-muted-foreground hover:text-foreground")}
      >
        <Pencil aria-hidden className="size-3.5" />
      </button>
    </HoverLabel>
  );
}
