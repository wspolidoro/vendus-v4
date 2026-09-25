import { useEffect, useState, useCallback } from "react";
import {
  isPushSupported,
  isStandalone,
  isIOS,
  subscribeUser,
  unsubscribeUser,
  getCurrentSubscription,
  isCurrentSubscriptionRegistered,
  hasCurrentVapidKey,
} from "@/lib/push";

export interface PushNotificationsState {
  supported: boolean;
  permission: NotificationPermission | "unsupported";
  subscribed: boolean;
  localSubscribed: boolean;
  backendRegistered: boolean;
  vapidKeyMismatch: boolean;
  standalone: boolean;
  needsIosInstall: boolean;
  loading: boolean;
}

export function usePushNotifications() {
  const [state, setState] = useState<PushNotificationsState>({
    supported: false,
    permission: "default",
    subscribed: false,
    localSubscribed: false,
    backendRegistered: false,
    vapidKeyMismatch: false,
    standalone: false,
    needsIosInstall: false,
    loading: true,
  });

  const refresh = useCallback(async () => {
    const supported = isPushSupported();
    const standalone = isStandalone();
    const ios = isIOS();
    const permission: NotificationPermission | "unsupported" = supported ? Notification.permission : "unsupported";
    let localSubscribed = false;
    let backendRegistered = false;
    let vapidKeyMismatch = false;
    if (supported) {
      const sub = await getCurrentSubscription();
      localSubscribed = !!sub && permission === "granted";
      if (localSubscribed && sub) {
        const usesCurrentKey = await hasCurrentVapidKey(sub);
        vapidKeyMismatch = usesCurrentKey === false;
        if (!vapidKeyMismatch) {
          backendRegistered = await isCurrentSubscriptionRegistered(sub);
        }
      }
    }
    setState({
      supported,
      permission,
      subscribed: localSubscribed && backendRegistered && !vapidKeyMismatch,
      localSubscribed,
      backendRegistered,
      vapidKeyMismatch,
      standalone,
      needsIosInstall: ios && !standalone,
      loading: false,
    });
  }, []);

  useEffect(() => {
    refresh();
    const onFocus = () => refresh();
    const onServiceWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type === "PUSH_SUBSCRIPTION_CHANGED") refresh();
    };
    window.addEventListener("focus", onFocus);
    navigator.serviceWorker?.addEventListener("message", onServiceWorkerMessage);
    return () => {
      window.removeEventListener("focus", onFocus);
      navigator.serviceWorker?.removeEventListener("message", onServiceWorkerMessage);
    };
  }, [refresh]);

  const enable = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const result = await subscribeUser();
    await refresh();
    return result;
  }, [refresh]);

  const disable = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    await unsubscribeUser();
    await refresh();
  }, [refresh]);

  return { ...state, enable, disable, refresh };
}
