import { NftBox } from "../NftBox";
import { HistoryList } from "./HistoryList";
import type { ArtworkActivity } from "./useArtworkActivity";

/** The window's History box (NFT3c Gate 2): created, listed, collected, sent, resold, offers made and ended; when, by
 * whom, for how much. */
export function NftHistory({ history }: { history: ArtworkActivity["history"] }) {
  return (
    <NftBox title="History">
      {history.state === "reading" ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <span aria-hidden className="hm-spinner [--hm-spinner-size:0.875rem]" />
          Reading the chain…
        </p>
      ) : history.state === "failed" ? (
        <p className="text-sm text-muted-foreground">{history.error}</p>
      ) : history.rows.length ? (
        <HistoryList rows={history.rows} />
      ) : (
        <p className="text-sm text-muted-foreground">Nothing yet.</p>
      )}
    </NftBox>
  );
}
