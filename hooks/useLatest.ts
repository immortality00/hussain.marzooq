import { useLayoutEffect, useRef } from "react";

/**
 * A ref that always holds the latest `value`, for a listener or callback set up once. It is filled while React
 * commits the render (a layout effect), so anything that can see the new page — a key press, a click, a later
 * effect — reads the new value. A passive effect fills it a moment later: a key press in that gap read the old
 * value (the popup's ← was dropped just after Previous turned on, e2e/work-address.spec.ts). `test/use-latest.test.ts`.
 */
export function useLatest<T>(value: T) {
  const ref = useRef(value);

  useLayoutEffect(() => {
    ref.current = value;
  });

  return ref;
}
