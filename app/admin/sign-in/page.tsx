import { AdminLoginForm } from "./AdminLoginForm";
import { LoginNotice } from "./LoginNotice";

export default function AdminLoginPage() {
  return (
    <main data-admin-shell className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-16">
      <div className="hm-glass-window rounded-[2rem] p-7">
        <span role="img" aria-label="Hussain.Art" className="hm-wordmark h-12" />

        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Admin</h1>

        <LoginNotice />

        <AdminLoginForm />
      </div>
    </main>
  );
}
