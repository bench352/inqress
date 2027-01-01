import type { ApiClient } from "./client";

export interface PushSubscriptionBody {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export function subscribePush(
  api: ApiClient,
  body: PushSubscriptionBody,
): Promise<void> {
  return api.post("/api/push/subscriptions", body);
}

export function unsubscribePush(
  api: ApiClient,
  endpoint: string,
): Promise<void> {
  return api.del("/api/push/subscriptions", { endpoint });
}
