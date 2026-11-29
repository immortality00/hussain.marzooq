"use client";

import { useState } from "react";
import { AdminButton } from "@/components/admin/AdminButton";
import { adminInputClasses } from "@/components/admin/admin-input";
import type { AskConfirm } from "@/components/admin/choice-dialog/ConfirmDialog";
import { historyCall } from "@/lib/nft/contract-calls";
import type { useTokenPanel } from "../../lib/mint/useTokenPanel";
import type { NftHistoryRecord } from "../../lib/types";

const MAX_BYTES = 500;
const bytesOf = (text: string) => new TextEncoder().encode(text).length;

/** The token's history log: exhibitions and publications, added on-chain for good. */
export function NftHistoryForm({
  tokenId,
  records,
  panel,
  ask,
  showError,
}: {
  tokenId: number;
  records: NftHistoryRecord[];
  panel: ReturnType<typeof useTokenPanel>;
  ask: AskConfirm;
  showError: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const [link, setLink] = useState("");

  async function add() {
    const clean = text.trim();
    const uri = link.trim() || null;
    if (!clean || bytesOf(clean) > MAX_BYTES) return showError("A history record is 1 to 500 bytes of text.");
    if (uri && (!/^(ipfs|https):\/\/\S+$/.test(uri) || bytesOf(uri) > 300)) {
      return showError("The link must start with ipfs:// or https:// (up to 300 characters).");
    }
    const ok = await ask({
      heading: "Add this record to the token's history?",
      detail: "It stays on the chain for good and can never be edited or removed.",
      action: "Add to history",
      variant: "solid",
    });
    if (!ok) return;
    if (await panel.act("collection", [historyCall(tokenId, clean, uri)], "Added to the token's history.", panel.keepHistory)) {
      setText("");
      setLink("");
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border p-4">
      {records.length ? (
        <ul className="space-y-2 text-sm">
          {records.map((record) => (
            <li key={record.operationHash} className="wrap-anywhere">
              {record.text}
              {record.uri ? <span className="block text-xs text-muted-foreground">{record.uri}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="Exhibited at…" className={adminInputClasses()} />
      <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://… or ipfs://…" className={adminInputClasses()} />
      <AdminButton disabled={panel.busy || !text.trim()} onClick={() => void add()}>
        Add to history
      </AdminButton>
    </div>
  );
}
