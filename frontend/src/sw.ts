import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { applicationServerKey } from "./pushKey";
import { appPath } from "./appPath";

declare let self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(
  new NavigationRoute(createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//, /^\/docs(?:\/|$)/],
  }),
);

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

interface PushPayload {
  title?: string;
  body?: string;
  tag?: string;
  requireInteraction?: boolean;
  data?: { url?: string };
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let payload: PushPayload = {};
      try {
        payload = event.data ? (event.data.json() as PushPayload) : {};
      } catch {
        // A malformed payload still shows a notification so Safari keeps the subscription.
      }
      await self.registration.showNotification(payload.title ?? "InQRess", {
        body: payload.body ?? "",
        tag: payload.tag,
        requireInteraction: payload.requireInteraction,
        icon: "/pwa-192x192.png",
        data: { url: payload.data?.url },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const to = appPath(event.notification.data?.url);
  if (!to) return;
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      if (clients.length > 0) {
        const client = clients[0];
        await client.focus();
        client.postMessage({ type: "inqress-navigate", to });
      } else {
        await self.clients.openWindow(to);
      }
    })(),
  );
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const infoRes = await fetch("/api/info", { credentials: "include" });
      if (infoRes.status === 401) return;
      if (!infoRes.ok) throw new Error(`Info failed: ${infoRes.status}`);
      const info = (await infoRes.json()) as { pushPublicKey: string };
      const subscription = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey(info.pushPublicKey),
      });
      try {
        const { endpoint, keys } = subscription.toJSON();
        if (!endpoint || !keys?.p256dh || !keys.auth) {
          throw new Error("Push subscription is missing its keys");
        }
        const res = await fetch("/api/push/subscriptions", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            endpoint,
            keys: { p256dh: keys.p256dh, auth: keys.auth },
          }),
        });
        if (res.status === 401) return;
        if (!res.ok) throw new Error(`Subscribe failed: ${res.status}`);
      } catch (err) {
        await subscription.unsubscribe().catch(() => {});
        throw err;
      }
    })(),
  );
});
