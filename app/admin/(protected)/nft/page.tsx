import { AdminScreen } from "@/components/admin/AdminScreen";
import { NFT_PARAMS } from "@/lib/admin-links";
import { NftCollectionScreen } from "./NftCollectionScreen";

export default function Page() {
  return (
    <AdminScreen reads={["nft", "alerts"]} stable={NFT_PARAMS}>
      <NftCollectionScreen />
    </AdminScreen>
  );
}
