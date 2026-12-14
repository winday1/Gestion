import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getMessaging, getToken, deleteToken, isSupported, onMessage, type Messaging } from 'firebase/messaging';
import { apiFetch, getSessionToken, resolveApiUrl } from './api.ts';
import type { FirebasePushConfig } from '../shared/types.ts';

let firebaseApp: FirebaseApp | null = null;
let firebaseMessaging: Messaging | null = null;
let cachedConfig: FirebasePushConfig | null = null;
let activeSwRegistration: ServiceWorkerRegistration | null = null;

export interface PushDeviceInfo {
  id: number;
  device_label: string;
  token_preview: string;
  fcm_token: string;
  updated_at: string;
}

export interface PushStatusPayload {
  enabled: boolean;
  serverPushConfigured: boolean;
  subscriptionsCount: number;
  devices: PushDeviceInfo[];
}

export async function fetchFirebasePushConfig(): Promise<{
  enabled: boolean;
  serverPushConfigured: boolean;
  config: FirebasePushConfig | null;
}> {
  const res = await apiFetch<{
    enabled: boolean;
    serverPushConfigured: boolean;
    config: FirebasePushConfig | null;
  }>('/api/push/config');
  if (res.config) {
    cachedConfig = res.config;
  }
  return res;
}

async function ensureMessaging(): Promise<{ messaging: Messaging; config: FirebasePushConfig; sw: ServiceWorkerRegistration }> {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    throw new Error('Ce navigateur ne prend pas en charge les notifications push Web.');
  }
  const supported = await isSupported();
  if (!supported) {
    throw new Error('Firebase Cloud Messaging n’est pas supporté sur ce navigateur ou ce contexte.');
  }

  const cfgRes = cachedConfig
    ? { enabled: true, config: cachedConfig }
    : await fetchFirebasePushConfig();

  if (!cfgRes.enabled || !cfgRes.config) {
    throw new Error('La configuration Firebase Messaging est absente côté serveur.');
  }

  const cfg = cfgRes.config;
  if (!firebaseApp) {
    const existing = getApps();
    firebaseApp =
      existing.length > 0
        ? existing[0]
        : initializeApp({
            apiKey: cfg.apiKey,
            authDomain: cfg.authDomain,
            projectId: cfg.projectId,
            storageBucket: cfg.storageBucket,
            messagingSenderId: cfg.messagingSenderId,
            appId: cfg.appId,
          });
  }

  if (!activeSwRegistration) {
    activeSwRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
  }

  if (!firebaseMessaging) {
    firebaseMessaging = getMessaging(firebaseApp);
  }

  return { messaging: firebaseMessaging, config: cfg, sw: activeSwRegistration };
}

export async function enableFirebasePushNotifications(): Promise<{ token: string }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    throw new Error('Les notifications ne sont pas disponibles sur cet appareil.');
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    throw new Error('Autorisation de notification refusée dans les réglages du navigateur.');
  }

  const { messaging, config, sw } = await ensureMessaging();
  const token = await getToken(messaging, {
    vapidKey: config.vapidKey,
    serviceWorkerRegistration: sw,
  });

  if (!token) {
    throw new Error('Impossible d’obtenir le jeton Firebase Cloud Messaging.');
  }

  await apiFetch('/api/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({
      fcmToken: token,
      deviceLabel: navigator.userAgent.slice(0, 100),
    }),
  });

  return { token };
}

export async function disableFirebasePushNotifications(fcmToken?: string): Promise<void> {
  try {
    if (firebaseMessaging) {
      await deleteToken(firebaseMessaging);
    }
  } catch {
    // ignore if no active client token
  }
  await apiFetch('/api/push/subscribe', {
    method: 'DELETE',
    body: JSON.stringify(fcmToken ? { fcmToken } : {}),
  });
}

export async function showNativeBrowserNotification(title: string, body: string, tag?: string): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const reg =
      activeSwRegistration ||
      ('serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/') : undefined);
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, {
        body,
        tag: tag || `mygestion-${Date.now()}`,
      });
      return;
    }
    new Notification(title, { body, tag });
  } catch {
    // ignore browser restriction
  }
}

export async function subscribeForegroundFirebaseMessages(
  onReceive: (payload: { title: string; body: string; linkModule?: string }) => void
): Promise<() => void> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return () => {};
    if (Notification.permission !== 'granted') return () => {};
    const { messaging } = await ensureMessaging();
    return onMessage(messaging, (payload) => {
      const title =
        payload.notification?.title || payload.data?.title || 'MY GESTION by iDEVENIR';
      const body =
        payload.notification?.body || payload.data?.body || 'Nouvelle notification institutionnelle.';
      onReceive({ title, body, linkModule: payload.data?.linkModule });
    });
  } catch {
    return () => {};
  }
}

export function connectNotificationStream(
  onNotification: (event: { id: number; title: string; message: string; linkModule?: string }) => void,
  onCommunityMessage?: (message: unknown) => void
): () => void {
  const token = getSessionToken();
  if (!token) return () => {};

  const controller = new AbortController();
  let stopped = false;

  async function listen() {
    try {
      const res = await fetch(resolveApiUrl('/api/notifications/stream'), {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (!res.ok || !res.body) return;

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';
        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventName = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            if (line.startsWith('data:')) dataLine += line.slice(5).trim();
          }
          if (eventName === 'notification' && dataLine) {
            try {
              const parsed = JSON.parse(dataLine);
              onNotification(parsed);
            } catch {
              // ignore invalid chunk
            }
          } else if (eventName === 'community_message' && dataLine && onCommunityMessage) {
            try {
              const parsed = JSON.parse(dataLine);
              onCommunityMessage(parsed);
            } catch {
              // ignore invalid chunk
            }
          }
        }
      }
    } catch {
      // stream closed or aborted
    }
  }

  void listen();

  return () => {
    stopped = true;
    controller.abort();
  };
}
