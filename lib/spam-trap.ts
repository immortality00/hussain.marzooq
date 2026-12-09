// The public forms' spam trap (LEAD1): a field people never see, labelled "Leave this empty" so an AI agent filling a
// form for someone leaves it alone too. `website` was its name until LEAD1; bots that learned it are still caught.
export const SPAM_TRAP_FIELD = "hm_extra";

const TRAP_KEYS = [SPAM_TRAP_FIELD, "website"];

/** Whether a submitted body filled the trap: any value but an empty string (a bot may send a number or an object). */
export function trapFilled(body: Record<string, unknown>): boolean {
  return TRAP_KEYS.some((key) => {
    const value = body[key];
    if (typeof value === "string") return value.trim().length > 0;
    return value !== undefined && value !== null;
  });
}
