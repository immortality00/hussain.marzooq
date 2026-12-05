"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { errorMessage, useAdminAction } from "@/hooks/useAdminAction";
import { readPushSupport, urlBase64ToUint8Array, withTimeout } from "@/lib/client/push-support";
import {
  deletePushDevice,
  forgetSavedPushDevice,
  registerAdminWorker,
  savedPushEndpoint,
  savePushDevice,
  sendTestPush,
} from "@/lib/client/admin-push-api";
import { runAfterAdminData } from "@/lib/client/admin-store";
import { useConfirmIdentity } from "@/components/admin/security/useConfirmIdentity";
import { endpointHash, pushDeviceState, type PushDevice } from "@/lib/push-subscription";
import { countOf } from "@/lib/plural";

const noopSubscribe = () => () => {};

type Local = { subscription: PushSubscription; hash: string } | null;

async function localOf(subscription: PushSubscription | null): Promise<Local> {
  if (!subscription || Notification.permission !== "granted") return null;
  return { subscription, hash: await endpointHash(subscription.endpoint) };
}

export function useAdminPush(publicKey: string | null, devices: PushDevice[]) {
  const support = useSyncExternalStore(noopSubscribe, readPushSupport, () => "checking" as const);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const resavingRef = useRef(false);
  const [local, setLocal] = useState<Local>(null);
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const { feedback, notify, run } = useAdminAction({ autoDismiss: true });
  const identity = useConfirmIdentity();

  const state = pushDeviceState({
    endpoint: local?.subscription.endpoint ?? null,
    hash: local?.hash ?? null,
    savedEndpoint: savedPushEndpoint(),
    devices,
  });

  useEffect(() => {
    if (!publicKey || support !== "supported") return;
    let cancelled = false;
    registerAdminWorker()
      .then(async (registration) => {
        registrationRef.current = registration;
        const next = await localOf(await registration.pushManager.getSubscription());
        if (cancelled) return;
        setBlocked(Notification.permission === "denied");
        setLocal(next);
      })
      .catch((error: unknown) => {
        if (!cancelled) notify("err", errorMessage(error, "Couldn't start notifications."));
      });
    return () => {
      cancelled = true;
    };
  }, [publicKey, support, notify]);

  useEffect(() => {
    if (state !== "resave" || !local || resavingRef.current) return;
    resavingRef.current = true;
    void runAfterAdminData(() =>
      savePushDevice(local.subscription)
        .catch((error: unknown) => notify("err", errorMessage(error, "Couldn't start notifications.")))
        .finally(() => {
          resavingRef.current = false;
        })
    );
  }, [state, local, notify]);

  async function act(fn: () => Promise<void | "cancelled">, successText?: string) {
    setBusy(true);
    const result = await run(fn);
    if (result !== null && result !== "cancelled" && successText) notify("ok", successText);
    setBusy(false);
  }

  async function subscribe(key: string) {
    try {
      const registration = registrationRef.current ?? (await registerAdminWorker());
      registrationRef.current = registration;
      const subscription = await withTimeout(
        registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(key),
        }),
        "The browser's push service didn't respond."
      );
      await savePushDevice(subscription);
      setLocal(await localOf(subscription));
    } catch (error) {
      if (Notification.permission !== "denied") throw error;
      setBlocked(true);
      throw new Error("Notifications are blocked for this site.");
    }
  }

  const enable = () => {
    if (!publicKey) return;
    return act(async () => {
      await subscribe(publicKey);
      setBlocked(false);
    }, "Notifications are on for this device.");
  };

  // Turning notifications off — here or for another device — carries Face ID / Touch ID (or the password).
  const disable = () =>
    act(async () => {
      const subscription = await registrationRef.current?.pushManager.getSubscription();
      if (subscription) {
        const answer = await identity.answer();
        if (!answer) return "cancelled";
        await deletePushDevice({ endpoint: subscription.endpoint }, answer);
        await subscription.unsubscribe();
      }
      forgetSavedPushDevice();
      setLocal(null);
    }, "Notifications are off for this device.");

  const sendTest = () =>
    act(async () => {
      const json = await sendTestPush();
      const sent = json?.sent ?? 0;
      const failed = json?.failed ?? 0;
      const count = countOf(sent, "device");
      notify(failed ? "err" : "ok", `Sent to ${count}${failed ? `, ${failed} failed` : ""}.`);
    });

  const removeDevice = (id: string) =>
    act(async () => {
      const answer = await identity.answer();
      if (!answer) return "cancelled";
      await deletePushDevice({ id }, answer);
    }, "Device removed.");

  return {
    support,
    subscribed: state !== "off",
    blocked,
    busy,
    feedback,
    enable,
    disable,
    sendTest,
    removeDevice,
    identityDialog: identity.dialog,
  };
}
