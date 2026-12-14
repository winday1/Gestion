import crypto from 'crypto';
import type { Response } from 'express';
import { db, registerNotificationListener, type DispatchedNotificationEvent } from './db.ts';

export interface FirebasePublicConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  vapidKey: string;
}

interface ServiceAccountCreds {
  project_id: string;
  client_email: string;
  private_key: string;
}

export function getFirebasePublicConfig(): FirebasePublicConfig | null {
  const apiKey = (process.env.VITE_FIREBASE_API_KEY || '').trim();
  const authDomain = (process.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim();
  const projectId = (process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  const storageBucket = (process.env.VITE_FIREBASE_STORAGE_BUCKET || '').trim();
  const messagingSenderId = (process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim();
  const appId = (process.env.VITE_FIREBASE_APP_ID || '').trim();
  const vapidKey = (process.env.VITE_FIREBASE_VAPID_KEY || '').trim();

  if (!apiKey || !projectId || !messagingSenderId || !appId || !vapidKey) {
    return null;
  }

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
    vapidKey,
  };
}

function parseServiceAccount(): ServiceAccountCreds | null {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) return null;
  try {
    const jsonStr = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const parsed = JSON.parse(jsonStr) as Partial<ServiceAccountCreds>;
    if (parsed.project_id && parsed.client_email && parsed.private_key) {
      return {
        project_id: parsed.project_id,
        client_email: parsed.client_email,
        private_key: parsed.private_key.replace(/\\n/g, '\n'),
      };
    }
  } catch {
    // ignore malformed optional env
  }
  return null;
}

export function isServerFcmConfigured(): boolean {
  return parseServiceAccount() !== null;
}

let cachedAccessToken: { token: string; expiresAt: number; email: string } | null = null;

async function getGoogleAccessToken(sa: ServiceAccountCreds): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessToken.email === sa.client_email && cachedAccessToken.expiresAt - 60 > now) {
    return cachedAccessToken.token;
  }

  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      sub: sa.client_email,
      aud: 'https://oauth2.googleapis.com/token',
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      iat: now,
      exp: now + 3600,
    })
  ).toString('base64url');

  const unsigned = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = signer.sign(sa.private_key).toString('base64url');
  const assertion = `${unsigned}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    return null;
  }

  const data = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) return null;

  cachedAccessToken = {
    token: data.access_token,
    expiresAt: now + (data.expires_in || 3600),
    email: sa.client_email,
  };
  return data.access_token;
}

export async function dispatchFcmToUser(event: DispatchedNotificationEvent): Promise<{ sent: number; failed: number }> {
  const sa = parseServiceAccount();
  if (!sa) return { sent: 0, failed: 0 };

  const tokens = db
    .prepare('SELECT fcm_token FROM push_subscriptions WHERE user_id = ?')
    .all(event.userId) as { fcm_token: string }[];

  if (tokens.length === 0) return { sent: 0, failed: 0 };

  const accessToken = await getGoogleAccessToken(sa);
  if (!accessToken) return { sent: 0, failed: tokens.length };

  let sent = 0;
  let failed = 0;

  for (const row of tokens) {
    try {
      const fcmRes = await fetch(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token: row.fcm_token,
              notification: {
                title: event.title,
                body: event.message,
              },
              data: {
                linkModule: event.linkModule || 'dashboard',
                notificationId: String(event.id),
              },
              webpush: {
                notification: {
                  icon: '/favicon.ico',
                  badge: '/favicon.ico',
                  requireInteraction: false,
                },
              },
            },
          }),
        }
      );

      if (fcmRes.ok) {
        sent++;
      } else {
        failed++;
        if (fcmRes.status === 404 || fcmRes.status === 410) {
          db.prepare('DELETE FROM push_subscriptions WHERE fcm_token = ?').run(row.fcm_token);
        }
      }
    } catch {
      failed++;
    }
  }

  return { sent, failed };
}

// --- Real-time SSE notification broadcaster for connected browser clients ---
const sseClients = new Map<number, Set<Response>>();

export function addSseClient(userId: number, res: Response): () => void {
  let set = sseClients.get(userId);
  if (!set) {
    set = new Set();
    sseClients.set(userId, set);
  }
  set.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      // client closed
    }
  }, 25000);

  return () => {
    clearInterval(heartbeat);
    const current = sseClients.get(userId);
    if (current) {
      current.delete(res);
      if (current.size === 0) {
        sseClients.delete(userId);
      }
    }
  };
}

export function broadcastSseNotification(event: DispatchedNotificationEvent) {
  const clients = sseClients.get(event.userId);
  if (!clients || clients.size === 0) return;
  const payload = `event: notification\ndata: ${JSON.stringify(event)}\n\n`;
  for (const client of clients) {
    try {
      client.write(payload);
    } catch {
      // ignore closed stream
    }
  }
}

export function broadcastCommunityMessageSse(userIds: number[], message: unknown) {
  const payload = `event: community_message\ndata: ${JSON.stringify(message)}\n\n`;
  const uniqueIds = new Set(userIds);
  for (const uid of uniqueIds) {
    const clients = sseClients.get(uid);
    if (!clients || clients.size === 0) continue;
    for (const client of clients) {
      try {
        client.write(payload);
      } catch {
        // ignore closed stream
      }
    }
  }
}

let initialized = false;
export function initPushDispatcher() {
  if (initialized) return;
  initialized = true;
  registerNotificationListener((event) => {
    broadcastSseNotification(event);
    void dispatchFcmToUser(event);
  });
}

initPushDispatcher();
