"use client";

import { useEffect, useRef } from "react";

/** Plays the popup's own close when Back left its address (`request` counts up), never for the count it opened at. */
export function useCloseRequest(request: number, close: () => void) {
  const handled = useRef(request);
  useEffect(() => {
    if (request === handled.current) return;
    handled.current = request;
    close();
  }, [request, close]);
}
