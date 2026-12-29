"use client";

import { buttonClasses } from "@/components/shared/Button";
import { useTezosWallet } from "@/hooks/useTezosWallet";

/** While a request waits in a wallet app on this phone, the way to it: the browser doesn't always switch by itself. */
export function OpenWalletApp({ className = buttonClasses("solid", "w-full justify-center") }: { className?: string }) {
  const { waitingApp } = useTezosWallet({ restore: false });
  if (!waitingApp) return null;
  return (
    <a href={waitingApp.link} data-no-transition className={className}>
      Open {waitingApp.name}
    </a>
  );
}
