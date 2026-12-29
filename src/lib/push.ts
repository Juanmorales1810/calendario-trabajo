import webpush from 'web-push';
import { db } from '@/lib/db';

const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const privateKey = process.env.VAPID_PRIVATE_KEY;

if (publicKey && privateKey) {
    webpush.setVapidDetails(
        `mailto:${process.env.VAPID_MAILTO ?? 'admin@horaswork.app'}`,
        publicKey,
        privateKey
    );
}

interface PushPayload {
    title: string;
    body: string;
    icon?: string;
    badge?: string;
    url?: string;
}

export interface PushSubscriptionData {
    endpoint: string;
    keys: { p256dh: string; auth: string };
}

export async function savePushSubscription(userId: string, sub: PushSubscriptionData) {
    await db.query(
        `insert into push_subscription ("userId", endpoint, p256dh, auth) values ($1, $2, $3, $4)
         on conflict ("userId", endpoint)
         do update set p256dh = excluded.p256dh, auth = excluded.auth, "updatedAt" = now()`,
        [userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth]
    );
}

export async function deletePushSubscription(userId: string, endpoint: string) {
    await db.query(`delete from push_subscription where "userId" = $1 and endpoint = $2`, [
        userId,
        endpoint,
    ]);
}

/**
 * Sends a push notification to all subscriptions belonging to a user.
 * Silently removes any expired/invalid subscriptions (410 Gone).
 */
export async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
    if (!publicKey || !privateKey) return;

    const { rows } = await db.query<{ endpoint: string; p256dh: string; auth: string }>(
        `select endpoint, p256dh, auth from push_subscription where "userId" = $1`,
        [userId]
    );

    const notification = JSON.stringify({
        icon: '/web-app-manifest-192x192.png',
        badge: '/web-app-manifest-192x192.png',
        url: '/',
        ...payload,
    });

    await Promise.allSettled(
        rows.map(async ({ endpoint, p256dh, auth }) => {
            try {
                await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, notification);
            } catch (err: unknown) {
                // 410 Gone = subscription expired; clean it up
                if ((err as { statusCode?: number }).statusCode === 410) {
                    await deletePushSubscription(userId, endpoint);
                }
            }
        })
    );
}
