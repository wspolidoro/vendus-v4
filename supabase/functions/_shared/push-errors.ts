// Authentication failures describe the sender, not an expired device endpoint.
export function isExpiredPushSubscription(status: number): boolean {
  return status === 404 || status === 410;
}
