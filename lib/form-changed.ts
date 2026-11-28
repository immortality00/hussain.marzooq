/** Whether a form's values differ from the ones it opened with (plain values: text, numbers, flags, lists). */
export function formChanged(current: unknown, opened: unknown): boolean {
  return JSON.stringify(current) !== JSON.stringify(opened);
}
