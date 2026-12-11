"use client";

import { useEffect } from "react";

import { listenForForegroundMessages } from "@/lib/firebase/messaging";

export function PwaRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      const config = new URLSearchParams({
        apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
        authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
        storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "",
        messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "",
        appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? ""
      });
      void navigator.serviceWorker.register(`/sw.js?${config.toString()}`, { scope: "/" });
    }
  }, []);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let active = true;
    void listenForForegroundMessages(() => {
      if (!active || typeof Notification === "undefined" || Notification.permission !== "granted") return;
      new Notification("Ministry update", { body: "A new authorized ministry update is available." });
    }).then((unsubscribe) => {
      if (active) stop = unsubscribe;
      else unsubscribe();
    });
    return () => {
      active = false;
      stop?.();
    };
  }, []);

  return null;
}
