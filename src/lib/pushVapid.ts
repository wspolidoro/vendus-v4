export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const bytes = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) bytes[i] = rawData.charCodeAt(i);
  return new Uint8Array(bytes.buffer.slice(0));
}

function asBytes(value: BufferSource): Uint8Array {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
}

export function applicationServerKeysEqual(
  current: BufferSource | null | undefined,
  expected: BufferSource | null | undefined,
): boolean {
  if (!current || !expected) return false;
  const currentBytes = asBytes(current);
  const expectedBytes = asBytes(expected);
  if (currentBytes.byteLength !== expectedBytes.byteLength) return false;
  for (let i = 0; i < currentBytes.byteLength; i++) {
    if (currentBytes[i] !== expectedBytes[i]) return false;
  }
  return true;
}

export function subscriptionUsesVapidKey(
  subscription: Pick<PushSubscription, "options"> | null | undefined,
  vapidPublicKey: string,
): boolean {
  if (!subscription || !vapidPublicKey) return false;
  return applicationServerKeysEqual(
    subscription.options.applicationServerKey,
    urlBase64ToUint8Array(vapidPublicKey) as unknown as BufferSource,
  );
}
