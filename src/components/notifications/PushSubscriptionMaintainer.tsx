import { useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import {
  getCurrentSubscription,
  hasCurrentVapidKey,
  isCurrentSubscriptionRegistered,
  isPushSupported,
  subscribeUser,
} from "@/lib/push";

/**
 * Repairs subscriptions created with an older VAPID key when an authenticated
 * user returns to the app. A missing browser subscription is left untouched so
 * a device that the user explicitly disabled is never enabled again.
 */
export function PushSubscriptionMaintainer() {
  const { user } = useAuth();
  const lastAttempt = useRef<{ endpoint: string; at: number } | null>(null);

  useEffect(() => {
    if (!user?.id || !isPushSupported()) return;

    let cancelled = false;
    let running = false;
    lastAttempt.current = null;
    const repairIfNeeded = async () => {
      if (running || cancelled || Notification.permission !== "granted") return;
      running = true;
      try {
        const subscription = await getCurrentSubscription();
        if (!subscription || cancelled) return;

        const usesCurrentKey = await hasCurrentVapidKey(subscription);
        if (usesCurrentKey === null || cancelled) return;
        const registered = usesCurrentKey
          ? await isCurrentSubscriptionRegistered(subscription)
          : false;
        if ((usesCurrentKey && registered) || cancelled) return;
        // A temporary network/backend failure must not block repair until reload.
        if (lastAttempt.current?.endpoint === subscription.endpoint &&
            Date.now() - lastAttempt.current.at < 60_000) return;

        lastAttempt.current = { endpoint: subscription.endpoint, at: Date.now() };
        const result = await subscribeUser();
        if (!result.ok) {
          console.warn("[push] automatic subscription repair failed", result.reason);
        }
      } catch (error) {
        console.warn("[push] automatic subscription repair failed", error);
      } finally {
        running = false;
      }
    };

    void repairIfNeeded();
    const onFocus = () => void repairIfNeeded();
    const onVisible = () => { if (document.visibilityState === "visible") void repairIfNeeded(); };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "PUSH_SUBSCRIPTION_CHANGED") void repairIfNeeded();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, [user?.id]);

  return null;
}
