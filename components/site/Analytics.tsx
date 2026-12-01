import Script from "next/script";
import { GOATCOUNTER_SETTINGS_SCRIPT } from "@/lib/analytics-path";
import { AnalyticsPageviews } from "@/components/site/AnalyticsPageviews";

// GoatCounter's pinned version (v5, 9 June 2025: "the versioned script will always remain the same") with its
// published integrity hash, checked against the file itself: the browser refuses any other file, so GoatCounter's
// server can never run changed code on the site (goatcounter.com/help/countjs-versions; count.js is ISC-licensed).
// A new version means a new file name and hash here.
export const GOATCOUNTER_SCRIPT = {
  src: "https://gc.zgo.at/count.v5.js",
  integrity: "sha384-atnOLvQb9t+jTSipvd75X2yginT4PjVbqDdlJAmxMm+wYElFmeR6EmLP5bYeoRVQ",
} as const;

export function SiteAnalytics() {
  const code = process.env.NEXT_PUBLIC_GOATCOUNTER_CODE?.trim();
  if (!code) return null;

  return (
    <>
      <Script id="goatcounter-settings" strategy="afterInteractive">
        {GOATCOUNTER_SETTINGS_SCRIPT}
      </Script>
      <Script
        async
        strategy="afterInteractive"
        data-goatcounter={`https://${code}.goatcounter.com/count`}
        src={GOATCOUNTER_SCRIPT.src}
        integrity={GOATCOUNTER_SCRIPT.integrity}
        crossOrigin="anonymous"
      />
      <AnalyticsPageviews />
    </>
  );
}
