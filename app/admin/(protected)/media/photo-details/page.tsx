import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminScreen } from "@/components/admin/AdminScreen";
import { BackToList } from "@/components/admin/BackToList";
import { MEDIA_LIST_PATH } from "../lib/media-list-address";
import { PhotoDetailsForm } from "./PhotoDetailsForm";

export default function PhotoDetailsPage() {
  return (
    <AdminScreen reads={["photoDetails", "pages"]}>
      <main>
        <AdminPageHeader title="Photo details" actions={<BackToList href={MEDIA_LIST_PATH} />} />
        <PhotoDetailsForm />
      </main>
    </AdminScreen>
  );
}
