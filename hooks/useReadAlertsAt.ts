"use client";

import { useEffect } from "react";
import { useAdminData } from "@/hooks/useAdminData";
import { unreadAt, type AlertPage } from "@/lib/alerts";
import { readAlertsAbout } from "@/lib/client/admin-alerts-api";

/** Opening a row reads the alerts about it — an inquiry expanded, a review's window, a draft or a page in its editor —
 * as opening the alert itself would: its badge goes, and every count with it. */
export function useReadAlertsAt(page: AlertPage, row: string | null | undefined) {
  const data = useAdminData();
  const ids = data && row ? unreadAt(data.alerts.open, page, row).map((alert) => alert.id) : [];
  const key = ids.join(",");
  useEffect(() => {
    if (key) readAlertsAbout(key.split(","));
  }, [key]);
}
