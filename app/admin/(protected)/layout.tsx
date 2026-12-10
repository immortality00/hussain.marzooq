import { AdminThemeToggle } from "@/components/admin/AdminThemeToggle";
import { AdminRail } from "@/components/admin/AdminRail";
import { AdminRailToggle } from "@/components/admin/AdminRailToggle";
import { AdminBackdrop } from "@/components/admin/AdminBackdrop";
import { AdminCommand } from "@/components/admin/command/AdminCommand";
import { AdminMobileNav } from "@/components/admin/AdminMobileNav";
import { AdminServiceWorker } from "@/components/admin/AdminServiceWorker";
import { AdminStickyRegion } from "@/components/admin/AdminStickyStack";
import { AdminButton } from "@/components/admin/AdminButton";
import { ADMIN_CONTENT_ID } from "@/components/admin/AdminPageCover";
import { ADMIN_TITLE_SLOT_ID } from "@/components/admin/AdminPageHeader";
import { AdminDataProvider } from "@/components/admin/AdminDataProvider";
import { AdminLogoutButton } from "@/components/admin/AdminLogoutButton";
import { AdminSessionNotice } from "@/components/admin/AdminSessionNotice";
import { AdminPullToRefresh } from "@/components/admin/AdminPullToRefresh";
import { BackToTop } from "@/components/site/BackToTop";

export default function AdminProtectedLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-admin-shell className="relative isolate min-h-dvh overflow-x-clip">
      <AdminBackdrop />
      <AdminPullToRefresh />
      {/* The page, which comes down with a pull to refresh. */}
      <div data-pull-moves className="mx-auto max-w-6xl px-2 pt-3 pb-24 md:px-4 md:py-6">
        <div className="hm-admin-grid md:grid md:gap-5">
          <aside className="hidden md:block">
            <div className="sticky top-6">
              <AdminRail />
            </div>
          </aside>

          <div className="hm-glass-window min-w-0 rounded-[2rem]">
            <header className="flex items-center gap-3 px-3 pt-3 pb-2 md:gap-4 md:px-6 md:pt-4 md:pb-3">
              <AdminRailToggle />
              <span role="img" aria-label="Hussain.Art" className="hm-wordmark h-8 shrink-0 md:h-9" />
              <div id={ADMIN_TITLE_SLOT_ID} className="flex min-w-0 flex-1 justify-center text-center" />
              <div className="flex shrink-0 items-center gap-1 md:gap-2">
                <AdminCommand />
                <AdminThemeToggle />
                <AdminButton href="/" variant="ghost" size="sm">
                  View site
                </AdminButton>
                <AdminLogoutButton />
              </div>
            </header>

            <section id={ADMIN_CONTENT_ID} tabIndex={-1} className="relative px-3 pt-2 pb-4 md:px-6 md:pt-3 md:pb-6">
              {children}
            </section>
          </div>
        </div>
      </div>

      <AdminStickyRegion />
      <AdminSessionNotice />
      <AdminDataProvider />
      <AdminServiceWorker />
      {/* Before the bottom nav, so the nav's sheet and its dimmed backdrop cover it. */}
      <BackToTop focusId={ADMIN_CONTENT_ID} className="fixed right-4 bottom-20 z-40 md:right-6 md:bottom-6" />
      <AdminMobileNav />
    </div>
  );
}
