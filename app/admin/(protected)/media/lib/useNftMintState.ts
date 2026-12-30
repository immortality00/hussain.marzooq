import { useState } from "react";
import { useAdminSlice } from "@/hooks/useAdminData";
import type { MediaItem } from "./types";

// The choices for an artwork minted on hussain.art, beside the NFT fields every NFT has
// (edition type, total, end and price live in useNftEditorState and serve both kinds).

export type NftWhere = "site" | "elsewhere";

export function useNftMintState(initial: MediaItem | null) {
  const [nft] = useAdminSlice("nft");
  const startWhere: NftWhere = !initial && nft.mintingOpen ? "site" : "elsewhere";

  const [where, setWhere] = useState<NftWhere>(startWhere);
  const [file, setFile] = useState<File | null>(null);
  /** An interactive artwork's page; `file` is then its cover. */
  const [page, setPage] = useState<File | null>(null);
  const [free, setFree] = useState(false);
  const [maxPerWallet, setMaxPerWallet] = useState("1");
  const [commercial, setCommercial] = useState(false);
  const [commercialPrice, setCommercialPrice] = useState("");
  const [royalty, setRoyalty] = useState(String(nft.settings.royaltyPercent));
  const [showPeople, setShowPeople] = useState(false);
  /** A mint whose registration is final but whose save failed: Save only finishes it. */
  const [registeredDraftId, setRegisteredDraftId] = useState<string | null>(null);

  function setOriginal(next: File | null, nextPage: File | null = null) {
    setFile(next);
    setPage(nextPage);
  }

  function resetMint() {
    setWhere(nft.mintingOpen ? "site" : "elsewhere");
    setOriginal(null);
    setFree(false);
    setMaxPerWallet("1");
    setCommercial(false);
    setCommercialPrice("");
    setRoyalty(String(nft.settings.royaltyPercent));
    setShowPeople(false);
    setRegisteredDraftId(null);
  }

  return {
    mintingOpen: nft.mintingOpen,
    networkLabel: nft.networkLabel,
    settings: nft.settings,
    where,
    setWhere,
    file,
    page,
    setOriginal,
    free,
    setFree,
    maxPerWallet,
    setMaxPerWallet,
    commercial,
    setCommercial,
    commercialPrice,
    setCommercialPrice,
    royalty,
    setRoyalty,
    showPeople,
    setShowPeople,
    registeredDraftId,
    setRegisteredDraftId,
    resetMint,
  };
}

export type NftMintState = ReturnType<typeof useNftMintState>;
