import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { deletePushSubscription, savePushSubscription } from '@/lib/push';
import { pushSubscriptionSchema } from '@/lib/schemas';
import { badRequest, getUser, unauthorized } from '@/lib/session';

const resubscribeSchema = z.object({
    old: pushSubscriptionSchema.pick({ endpoint: true }).nullable(),
    new: pushSubscriptionSchema,
});

/**
 * POST /api/push/resubscribe
 * Called by the SW's `pushsubscriptionchange` event to replace an expired subscription.
 */
export async function POST(req: NextRequest) {
    const user = await getUser();
    if (!user) return unauthorized();
    const { data, error } = resubscribeSchema.safeParse(await req.json().catch(() => null));
    if (error) return badRequest('Suscripción inválida');

    if (data.old) await deletePushSubscription(user.id, data.old.endpoint);
    await savePushSubscription(user.id, data.new);
    return NextResponse.json({ ok: true });
}
