import { NextRequest, NextResponse } from 'next/server';
import { deletePushSubscription, savePushSubscription } from '@/lib/push';
import { pushSubscriptionSchema } from '@/lib/schemas';
import { badRequest, getUser, unauthorized } from '@/lib/session';

// POST /api/push/subscribe — save a new push subscription
export async function POST(req: NextRequest) {
    const user = await getUser();
    if (!user) return unauthorized();
    const { data, error } = pushSubscriptionSchema.safeParse(await req.json().catch(() => null));
    if (error) return badRequest('Suscripción inválida');

    await savePushSubscription(user.id, data);
    return NextResponse.json({ ok: true });
}

// DELETE /api/push/subscribe — remove an existing push subscription
export async function DELETE(req: NextRequest) {
    const user = await getUser();
    if (!user) return unauthorized();
    const { data, error } = pushSubscriptionSchema
        .pick({ endpoint: true })
        .safeParse(await req.json().catch(() => null));
    if (error) return badRequest('Endpoint requerido');

    await deletePushSubscription(user.id, data.endpoint);
    return NextResponse.json({ ok: true });
}
