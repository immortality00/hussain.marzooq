// What is typed on a screen and not saved yet (useUnsavedEdits): a pull to refresh asks before it reloads the page
// over it. Screens register while they hold unsaved edits and leave once saved or closed.

const unsaved = new Set<symbol>();
let leaveUntil = 0;

/** How long a confirmed reload may pass the browser's own "Leave site?" prompt. */
const LEAVE_WINDOW_MS = 5000;

export function noteUnsavedEdits(id: symbol, dirty: boolean) {
  if (dirty) unsaved.add(id);
  else unsaved.delete(id);
}

export function hasUnsavedEdits() {
  return unsaved.size > 0;
}

/** The visitor chose to reload anyway: for a moment the page may unload without the browser asking again. */
export function leaveWithoutAsking() {
  leaveUntil = Date.now() + LEAVE_WINDOW_MS;
}

export function leavingWithoutAsking() {
  return Date.now() < leaveUntil;
}
