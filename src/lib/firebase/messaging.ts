import { getMessaging, isSupported, onMessage, onRegistered, register, unregister } from "firebase/messaging";

import { getFirebaseServices } from "./client";
import { registerNotificationDeviceCommand, unregisterNotificationDeviceCommand } from "./commands";

const installationStorageKey = "griggs-kids:notification-installation";

function isLocalEmulator(): boolean {
  return process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";
}

async function messagingContext() {
  if (typeof window === "undefined" || isLocalEmulator() || !("serviceWorker" in navigator)) return null;
  if (!(await isSupported())) return null;
  const { app } = getFirebaseServices();
  const messaging = getMessaging(app);
  const registration = await navigator.serviceWorker.ready;
  return { messaging, registration };
}

export async function registerWebPushDevice(organizationId: string): Promise<{ status: "registered" | "unsupported" | "denied"; installationId?: string }> {
  const context = await messagingContext();
  if (!context) return { status: "unsupported" };
  if (Notification.permission === "denied") return { status: "denied" };
  if (Notification.permission === "default") {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return { status: "denied" };
  }
  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY?.trim();
  if (!vapidKey) return { status: "unsupported" };
  return new Promise((resolve, reject) => {
    let settled = false;
    const stop = onRegistered(context.messaging, (installationId) => {
      void registerNotificationDeviceCommand({ organizationId, installationId, platform: "web", permission: "granted", idempotencyKey: crypto.randomUUID() }).then((result) => {
        sessionStorage.setItem(installationStorageKey, installationId);
        settled = true;
        stop();
        resolve({ status: result.status === "active" ? "registered" : "denied", installationId });
      }).catch((error) => { stop(); if (!settled) reject(error); });
    });
    void register(context.messaging, { vapidKey, serviceWorkerRegistration: context.registration }).catch((error) => { stop(); if (!settled) reject(error); });
  });
}

export async function unregisterWebPushDevice(organizationId: string): Promise<void> {
  const installationId = sessionStorage.getItem(installationStorageKey);
  const context = await messagingContext();
  let backendError: unknown;
  if (installationId) {
    try {
      await unregisterNotificationDeviceCommand({ organizationId, installationId, idempotencyKey: crypto.randomUUID() });
    } catch (error) {
      backendError = error;
    }
  }
  if (context) await unregister(context.messaging).catch(() => undefined);
  sessionStorage.removeItem(installationStorageKey);
  if (backendError) throw backendError;
}

export async function listenForForegroundMessages(handler: (payload: unknown) => void): Promise<() => void> {
  const context = await messagingContext();
  if (!context) return () => undefined;
  return onMessage(context.messaging, handler);
}
