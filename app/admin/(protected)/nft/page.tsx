import { AdminScreen } from "@/components/admin/AdminScreen";
import { NftCollectionScreen } from "./NftCollectionScreen";

export default function Page() {
  return (
    <AdminScreen reads={["nft"]}>
      <NftCollectionScreen />
    </AdminScreen>
  );
}
