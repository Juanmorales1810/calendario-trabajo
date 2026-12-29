import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { getUser, notFound, unauthorized } from '@/lib/session';

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const [user, { id }] = await Promise.all([getUser(), params]);
    if (!user) return unauthorized();
    if (!z.guid().safeParse(id).success) return notFound();

    const { rowCount } = await db.query(
        `delete from banco_movimiento where id = $1 and "userId" = $2`,
        [id, user.id]
    );
    return rowCount ? NextResponse.json({ ok: true }) : notFound();
}
