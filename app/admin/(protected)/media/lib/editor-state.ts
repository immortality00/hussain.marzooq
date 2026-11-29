import { useBaseMediaEditorState } from "./useBaseMediaEditorState";
import { useMediaAppearancesState } from "./useMediaAppearancesState";
import { useNftEditorState } from "./useNftEditorState";
import { useNftMintState } from "./useNftMintState";
import type { MediaCategory, MediaItem } from "./types";

export function useMediaEditorState(initial: MediaItem | null) {
  const base = useBaseMediaEditorState(initial);
  const nft = useNftEditorState(initial);
  const appearanceState = useMediaAppearancesState(initial);
  const mint = useNftMintState(initial);

  function resetFields(keepBanner: boolean, clearBanner?: () => void) {
    base.resetBaseFields();
    nft.resetNftFields();
    appearanceState.resetAppearances();
    mint.resetMint();

    if (!keepBanner && clearBanner) {
      clearBanner();
    }
  }

  function loadIntoState(m: MediaItem) {
    base.loadBaseIntoState(m);
    nft.loadNftIntoState(m);
    appearanceState.loadAppearancesIntoState(m);
  }

  function setPrimaryCategory(key: MediaCategory) {
    base.setPrimaryCategory(key);

    if (key === "nft") {
      base.setMode("upload");
      base.setEmbedUrl("");
      nft.setNftEditionType("1/1");
      nft.setNftStatus("available");
    }
  }

  return {
    ...base,
    ...nft,
    ...appearanceState,
    mint,
    setPrimaryCategory,
    loadIntoState,
    resetFields,
  };
}