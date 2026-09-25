import { supabase } from "@/integrations/supabase/client";
import { subscriptionUsesVapidKey, urlBase64ToUint8Array } from "@/lib/pushVapid";

// Chave VAPID pública é buscada em runtime via edge function `vapid-public`.
// Ela é gerada/rotacionada pelo Super Admin em Identidade Visual → Push Notifications.
let cachedVapidPublic: string | null = null;
export async function getVapidPublicKey(forceRefresh = false): Promise<string | null> {
  if (cachedVapidPublic && !forceRefresh) return cachedVapidPublic;
  try {
    const { data, error } = await supabase.functions.invoke("vapid-public", { method: "GET" });
    if (error) return null;
    if (data?.configured && typeof data.public_key === "string") {
      cachedVapidPublic = data.public_key;
      return cachedVapidPublic;
    }
  } catch (e) {
    console.warn("[push] fetch vapid-public failed", e);
  }
  return null;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as any).standalone === true
  );
}

export function detectPlatform(): string {
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  if (/android/.test(ua)) return "android";
  return "desktop";
}

export function isIOS(): boolean {
  return detectPlatform() === "ios";
}

export async function getRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!isPushSupported()) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration("/");
    if (existing) return existing;
    return await navigator.serviceWorker.register("/sw.js");
  } catch (e) {
    console.error("[push] SW register failed", e);
    return null;
  }
}

export async function getCurrentSubscription(): Promise<PushSubscription | null> {
  const reg = await getRegistration();
  if (!reg) return null;
  return await reg.pushManager.getSubscription();
}

export async function isCurrentSubscriptionRegistered(current?: PushSubscription | null): Promise<boolean> {
  const sub = current === undefined ? await getCurrentSubscription() : current;
  if (!sub) return false;

  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("id")
    .eq("endpoint", sub.endpoint)
    .is("revoked_at", null)
    .maybeSingle();

  if (error) {
    console.warn("[push] backend subscription status check failed", error);
    return false;
  }

  return !!data?.id;
}

export async function hasCurrentVapidKey(subscription: PushSubscription): Promise<boolean | null> {
  const vapidPublicKey = await getVapidPublicKey(true);
  if (!vapidPublicKey) return null;
  return subscriptionUsesVapidKey(subscription, vapidPublicKey);
}

async function removeSubscription(subscription: PushSubscription): Promise<boolean> {
  const endpoint = subscription.endpoint;
  try {
    const removed = await subscription.unsubscribe();
    if (!removed) return false;
  } catch (e) {
    console.warn("[push] browser unsubscribe failed", e);
    return false;
  }

  try {
    const { error } = await supabase.functions.invoke("push-unsubscribe", { body: { endpoint } });
    if (error) console.warn("[push] backend unsubscribe failed", error);
  } catch (e) {
    console.warn("[push] backend unsubscribe failed", e);
  }
  return true;
}

export interface SubscribeUserResult {
  ok: boolean;
  reason?: string;
  repaired?: boolean;
}

export async function subscribeUser(): Promise<SubscribeUserResult> {
  if (!isPushSupported()) return { ok: false, reason: "unsupported" };

  // iOS only allows push when installed as standalone PWA.
  if (isIOS() && !isStandalone()) {
    return { ok: false, reason: "ios_needs_install" };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { ok: false, reason: "denied" };

  const reg = await getRegistration();
  if (!reg) return { ok: false, reason: "no_sw" };

  const vapidPub = await getVapidPublicKey(true);
  if (!vapidPub) return { ok: false, reason: "vapid_unavailable" };

  let sub = await reg.pushManager.getSubscription();
  let repaired = false;
  if (sub && !subscriptionUsesVapidKey(sub, vapidPub)) {
    const removed = await removeSubscription(sub);
    if (!removed) return { ok: false, reason: "vapid_resubscribe_failed" };
    sub = null;
    repaired = true;
  }

  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPub) as unknown as BufferSource,
      });
    } catch (e: any) {
      console.error("[push] subscribe failed", e);
      return { ok: false, reason: e?.message || "subscribe_failed" };
    }
  }

  const json = sub.toJSON();
  const { error } = await supabase.functions.invoke("push-subscribe", {
    body: {
      endpoint: json.endpoint,
      keys: json.keys,
      user_agent: navigator.userAgent,
      platform: detectPlatform(),
      is_standalone: isStandalone(),
      vapid_public_key: vapidPub,
    },
  });
  if (error) {
    console.error("[push] backend register failed", error);
    return { ok: false, reason: error.message || "backend_failed" };
  }
  return { ok: true, repaired };
}

export async function unsubscribeUser(): Promise<boolean> {
  const sub = await getCurrentSubscription();
  if (!sub) return true;
  return removeSubscription(sub);
}
